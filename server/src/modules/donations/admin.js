// Admin side of donations (inside the admin panel's guarded scope):
//   GET  /admin/donations                — gifts by status, with this month's totals
//   GET  /admin/donations/:id/receipt    — the receipt (image / PDF, shown inline)
//   POST /admin/donations/:id/approve    — body { amount? }: the söm that arrived; the donor is thanked
//   POST /admin/donations/:id/reject     — body { reason }
//   POST /admin/donations/:id/hide       — body { public }: show / hide it on the wall
//   POST /admin/donations/:id/reply      — body { text }: a thank-you note, sent to the donor as a notice
//   GET  /admin/donation-settings        — { enabled, goal }
//   PUT  /admin/donation-settings
import { and, count, desc, eq, gte, sum } from 'drizzle-orm'
import { Readable } from 'node:stream'
import { schema } from '../../db/index.js'
import { AppError, badRequest, notFound } from '../../lib/errors.js'
import { R2_MARK, privateR2 } from '../../lib/r2.js'
import { DONATE_MAX } from '../../../../shared/donate.js'
import { DONATE_KEY, readDonateSettings, tashkentMonthStart } from './routes.js'

const { donations: dn, users, adminSettings } = schema
const idParams = { type: 'object', properties: { id: { type: 'string', maxLength: 64 } } }

export async function donationAdminRoutes(admin) {
  const { db, storage, config, notifier } = admin.ctx
  const vault = privateR2(config.r2)

  admin.get(
    '/donations',
    {
      schema: {
        hide: true,
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['pending', 'approved', 'rejected', 'all'], default: 'pending' },
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
          },
        },
      },
    },
    async (req) => {
      const { status, page, limit } = req.query
      const cond = status === 'all' ? undefined : eq(dn.status, status)
      const [rows, [{ total }], byStatus, [month], settings] = await Promise.all([
        db
          .select({ d: dn, u: { id: users.id, name: users.name, email: users.email, phone: users.phone, telegramUsername: users.telegramUsername } })
          .from(dn)
          .leftJoin(users, eq(users.id, dn.userId))
          .where(cond)
          .orderBy(status === 'pending' ? dn.createdAt : desc(dn.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(dn).where(cond),
        db.select({ status: dn.status, n: count(), som: sum(dn.amount) }).from(dn).groupBy(dn.status),
        db.select({ n: count(), som: sum(dn.amount) }).from(dn).where(and(eq(dn.status, 'approved'), gte(dn.reviewedAt, tashkentMonthStart()))),
        readDonateSettings(db),
      ])
      const counts = { pending: 0, approved: 0, rejected: 0 }
      const amounts = { pending: 0, approved: 0, rejected: 0 }
      for (const r of byStatus) {
        counts[r.status] = Number(r.n)
        amounts[r.status] = Number(r.som ?? 0)
      }
      return {
        items: rows.map(({ d, u }) => ({
          id: d.id,
          amount: d.amount,
          method: d.method,
          name: d.name,
          message: d.message,
          public: d.public,
          status: d.status,
          reason: d.reason,
          reply: d.reply,
          repliedAt: d.repliedAt,
          receiptMime: d.receiptMime,
          createdAt: d.createdAt,
          reviewedAt: d.reviewedAt,
          user: u?.id ? u : null,
        })),
        total: Number(total),
        counts,
        amounts,
        month: { n: Number(month?.n ?? 0), som: Number(month?.som ?? 0) },
        settings,
      }
    },
  )

  admin.get('/donations/:id/receipt', { schema: { hide: true, params: idParams } }, async (req, reply) => {
    const [d] = await db.select({ key: dn.receiptKey, mime: dn.receiptMime }).from(dn).where(eq(dn.id, req.params.id)).limit(1)
    if (!d) throw notFound('Çek topilmadi')
    let body = null
    if (d.key.startsWith(R2_MARK)) {
      const res = vault ? await vault.get(d.key.slice(R2_MARK.length)) : null
      if (!res?.body) throw notFound('Çek topilmadi')
      body = Readable.fromWeb(res.body)
    } else if (!(await storage.exists(d.key))) throw notFound('Çek topilmadi')
    reply.header('content-type', d.mime)
    reply.header('content-disposition', `inline; filename="${req.params.id}.${d.key.split('.').pop()}"`)
    if (!d.mime.includes('pdf')) reply.header('content-security-policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox")
    reply.header('x-content-type-options', 'nosniff')
    reply.header('cache-control', 'private, max-age=3600')
    return reply.send(body ?? storage.stream(d.key))
  })

  admin.post(
    '/donations/:id/approve',
    {
      // body (optional): { amount } — the söm that arrived, when it differs from what the donor said
      schema: { hide: true, params: idParams },
    },
    async (req) => {
      const amount = req.body && typeof req.body === 'object' ? req.body.amount : null
      if (amount != null && (!Number.isInteger(amount) || amount < 1 || amount > DONATE_MAX)) throw badRequest('Tuşgan summa butun son bölişi kerak')
      const [row] = await db
        .update(dn)
        .set({ status: 'approved', reviewedAt: new Date(), reason: null, ...(amount ? { amount } : {}) })
        .where(and(eq(dn.id, req.params.id), eq(dn.status, 'pending')))
        .returning()
      if (!row) {
        const [d] = await db.select({ status: dn.status }).from(dn).where(eq(dn.id, req.params.id)).limit(1)
        if (!d) throw notFound('Donat topilmadi')
        throw new AppError(409, 'DONATION_DECIDED', 'Bu donat allaqaçon körib çiqilgan')
      }
      if (row.userId) await notifier.send(row.userId, 'donation.thanks', { amount: row.amount, name: row.name ?? null, public: row.public }, '#/')
      return { id: row.id, status: row.status, amount: row.amount, reviewedAt: row.reviewedAt }
    },
  )

  admin.post(
    '/donations/:id/reject',
    {
      schema: {
        hide: true,
        params: idParams,
        body: { type: 'object', required: ['reason'], additionalProperties: false, properties: { reason: { type: 'string', minLength: 2, maxLength: 300 } } },
      },
    },
    async (req) => {
      const [row] = await db
        .update(dn)
        .set({ status: 'rejected', reviewedAt: new Date(), reason: req.body.reason.trim() })
        .where(and(eq(dn.id, req.params.id), eq(dn.status, 'pending')))
        .returning()
      if (!row) throw new AppError(409, 'DONATION_DECIDED', 'Bu donat allaqaçon körib çiqilgan')
      return { id: row.id, status: row.status, reason: row.reason }
    },
  )

  admin.post(
    '/donations/:id/hide',
    { schema: { hide: true, params: idParams, body: { type: 'object', required: ['public'], additionalProperties: false, properties: { public: { type: 'boolean' } } } } },
    async (req) => {
      const [row] = await db.update(dn).set({ public: req.body.public }).where(eq(dn.id, req.params.id)).returning()
      if (!row) throw notFound('Donat topilmadi')
      return { id: row.id, public: row.public }
    },
  )

  admin.post(
    '/donations/:id/reply',
    {
      schema: {
        hide: true,
        params: idParams,
        body: { type: 'object', required: ['text'], additionalProperties: false, properties: { text: { type: 'string', minLength: 2, maxLength: 1500 } } },
      },
    },
    async (req) => {
      const text = req.body.text.trim()
      if (text.length < 2) throw badRequest('Taşakkurnoma matni böş')
      const [d] = await db.select({ userId: dn.userId, status: dn.status }).from(dn).where(eq(dn.id, req.params.id)).limit(1)
      if (!d) throw notFound('Donat topilmadi')
      if (d.status === 'rejected') throw new AppError(409, 'DONATION_REJECTED', 'Rad etilgan donatga taşakkurnoma yozib bölmaydi')
      if (!d.userId) throw new AppError(409, 'DONATION_NO_USER', 'Bu donatning hisobi yöq — taşakkurnoma yetib bormaydi')
      const [row] = await db.update(dn).set({ reply: text, repliedAt: new Date() }).where(eq(dn.id, req.params.id)).returning()
      await notifier.send(row.userId, 'donation.reply', { id: row.id, amount: row.amount, name: row.name ?? null, reply: text }, '#/')
      return { id: row.id, reply: row.reply, repliedAt: row.repliedAt }
    },
  )

  admin.get('/donation-settings', { schema: { hide: true } }, async () => readDonateSettings(db))

  admin.put(
    '/donation-settings',
    {
      schema: {
        hide: true,
        body: {
          type: 'object',
          additionalProperties: false,
          properties: { enabled: { type: 'boolean' }, goal: { type: 'integer', minimum: 10_000, maximum: 10_000_000_000 } },
        },
      },
    },
    async (req) => {
      const value = { ...(await readDonateSettings(db)), ...req.body }
      await db
        .insert(adminSettings)
        .values({ key: DONATE_KEY, value })
        .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt: new Date() } })
      return value
    },
  )
}
