// Admin side of donations (inside the admin panel's guarded scope):
//   GET  /admin/donations                — gifts by status, with today / this week / this month totals (+ the period before)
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
import { DONATE_KEY, readDonateSettings, tashkentDayStart, tashkentMonthStart, tashkentWeekStart } from './routes.js'

const { donations: dn, users, adminSettings } = schema
const idParams = { type: 'object', properties: { id: { type: 'string', maxLength: 64 } } }

export async function donationAdminRoutes(admin) {
  const { db, storage, config, notifier } = admin.ctx
  const vault = privateR2(config.r2)

  const DAY = 86_400_000
  /**
   * Approved söm by when they were approved (Tashkent time): today, this week (from Monday),
   * this month, each with the period before it up to the same moment, plus the last 14 days.
   */
  async function periodTotals(now = new Date()) {
    const day = tashkentDayStart(now)
    const week = tashkentWeekStart(now)
    const month = tashkentMonthStart(now)
    const prevMonth = tashkentMonthStart(new Date(month.getTime() - DAY))
    const since = Math.min(prevMonth.getTime(), day.getTime() - 13 * DAY)
    const span = now.getTime() - month.getTime()
    const end = new Date(now.getTime() + 1)
    const ranges = {
      day: [day, end],
      prevDay: [new Date(day.getTime() - DAY), new Date(now.getTime() - DAY)],
      week: [week, end],
      prevWeek: [new Date(week.getTime() - 7 * DAY), new Date(now.getTime() - 7 * DAY)],
      month: [month, end],
      // the same stretch of last month (capped at its end)
      prevMonth: [prevMonth, new Date(Math.min(prevMonth.getTime() + span, month.getTime()))],
    }
    const rows = await db
      .select({ at: dn.reviewedAt, som: dn.amount })
      .from(dn)
      .where(and(eq(dn.status, 'approved'), gte(dn.reviewedAt, new Date(since))))
    const out = {}
    for (const k of Object.keys(ranges)) out[k] = { n: 0, som: 0 }
    const days = Array(14).fill(0)
    for (const r of rows) {
      const t = new Date(r.at).getTime()
      const som = Number(r.som) || 0
      for (const [k, [a, b]] of Object.entries(ranges)) {
        if (t >= a.getTime() && t < b.getTime()) {
          out[k].n += 1
          out[k].som += som
        }
      }
      const d = Math.floor((t - (day.getTime() - 13 * DAY)) / DAY)
      if (d >= 0 && d < 14) days[d] += som
    }
    return { ...out, days }
  }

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
      const [rows, [{ total }], byStatus, periods, settings] = await Promise.all([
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
        periodTotals(),
        readDonateSettings(db),
      ])
      const month = periods.month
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
        month,
        periods,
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
