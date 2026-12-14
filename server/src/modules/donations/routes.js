// Donations («Qöllab-quvvatlaş») — a gift to the project by card transfer:
//   GET  /donations   — public: the cards, this month's goal and what came in, the supporters' wall
//   POST /donations   — multipart: amount, method, name, message, public (1/0), receipt (photo or PDF)
// The team checks each receipt in the admin panel (admin.js); an approved gift counts toward the goal,
// shows on the wall when the donor allowed it, and the donor gets a thank-you notice.
import { and, count, desc, eq, gte, sum } from 'drizzle-orm'
import { readFile } from 'node:fs/promises'
import { schema } from '../../db/index.js'
import { AppError, badRequest } from '../../lib/errors.js'
import { detectType } from '../../lib/filetypes.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import { R2_MARK, privateR2 } from '../../lib/r2.js'
import { RECEIPT_MAX_MB } from '../../../../shared/coins.js'
import { DONATE_GOAL, DONATE_MAX, DONATE_MAX_PENDING, DONATE_MESSAGE_MAX, DONATE_MIN, DONATE_NAME_MAX, DONATE_PRESETS } from '../../../../shared/donate.js'
import { fmtSom, liveCards, readCards } from '../payments/routes.js'
import { sha256 } from '../payments/check.js'

const { donations: dn, adminSettings, botUsers } = schema
const RECEIPT_TYPES = new Set(['pdf', 'png', 'jpg', 'webp', 'heic'])
export const DONATE_KEY = 'donations'
const HOUR = 3_600_000

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
/** One line of plain text: no control characters, spaces squeezed. */
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** The first day of this month in Tashkent (UTC+5). */
export function tashkentMonthStart(now = new Date()) {
  const t = new Date(now.getTime() + 5 * HOUR)
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 5 * HOUR)
}

/** The start of today (Tashkent) and of this week (Monday, Tashkent), as Dates. */
export function tashkentDayStart(now = new Date()) {
  const t = new Date(now.getTime() + 5 * HOUR)
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - 5 * HOUR)
}
export function tashkentWeekStart(now = new Date()) {
  const day = tashkentDayStart(now)
  const dow = (new Date(day.getTime() + 5 * HOUR).getUTCDay() + 6) % 7 // Monday = 0
  return new Date(day.getTime() - dow * 24 * HOUR)
}

/** The team's settings: { enabled, goal }. */
export async function readDonateSettings(db) {
  const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, DONATE_KEY)).limit(1)
  const v = row?.value ?? {}
  return { enabled: v.enabled !== false, goal: Number.isInteger(v.goal) && v.goal > 0 ? v.goal : DONATE_GOAL }
}

export const wallOut = (d) => ({ id: d.id, name: d.name || null, message: d.message || null, amount: d.amount, at: d.reviewedAt ?? d.createdAt })

/** @param {import('fastify').FastifyInstance} app */
export default async function donationRoutes(app) {
  const { db, storage, config, botApi } = app.ctx
  const vault = privateR2(config.r2)

  /** Every admin of @qalamaii_bot hears about a new gift (they check it in the web panel). */
  async function tellAdmins(text) {
    if (!botApi) return
    const rows = await db.select({ id: botUsers.telegramId }).from(botUsers).where(eq(botUsers.isAdmin, true))
    const ids = [...new Set([...(config.bot?.adminIds ?? []), ...rows.map((r) => String(r.id))])]
    for (const id of ids) await botApi.sendMessage(id, text, { link_preview_options: { is_disabled: true } }).catch(() => {})
  }

  app.get('/', { schema: { tags: ['donations'], summary: 'Qöllab-quvvatlaş: kartalar, oylik maqsad, homiylar' } }, async (req, reply) => {
    reply.header('cache-control', 'public, max-age=20')
    const since = tashkentMonthStart()
    const approved = eq(dn.status, 'approved')
    const [settings, cards, [month], [all], wall] = await Promise.all([
      readDonateSettings(db),
      readCards(db),
      db.select({ som: sum(dn.amount), n: count() }).from(dn).where(and(approved, gte(dn.reviewedAt, since))),
      db.select({ n: count() }).from(dn).where(approved),
      db.select().from(dn).where(and(approved, eq(dn.public, true))).orderBy(desc(dn.reviewedAt)).limit(24),
    ])
    return {
      enabled: settings.enabled,
      methods: liveCards(cards),
      presets: DONATE_PRESETS,
      min: DONATE_MIN,
      max: DONATE_MAX,
      receiptMaxMb: RECEIPT_MAX_MB,
      goal: { amount: settings.goal, raised: Number(month?.som ?? 0), supporters: Number(month?.n ?? 0), since },
      supporters: Number(all?.n ?? 0),
      wall: wall.map(wallOut),
    }
  })

  app.post(
    '/',
    {
      preHandler: app.authenticate,
      config: { rateLimit: { max: 6, timeWindow: '10 minutes' } },
      schema: { tags: ['donations'], summary: 'Donat çekini yuboriş — multipart: amount, method, name, message, public, receipt', consumes: ['multipart/form-data'] },
    },
    async (req, reply) => {
      if (!req.isMultipart()) throw badRequest('Çek multipart/form-data körinişida yuborilişi kerak')
      const id = newId(ID_PREFIX.donation)
      const tmpKey = `.tmp/${id}`
      const fields = {}
      let receipt = null
      try {
        for await (const part of req.parts({ limits: { fileSize: RECEIPT_MAX_MB * 1048576, files: 1 } })) {
          if (part.type === 'file') {
            if (part.fieldname !== 'receipt' || receipt) {
              part.file.resume()
              continue
            }
            const { size, head } = await storage.putStream(tmpKey, part.file, { maxBytes: RECEIPT_MAX_MB * 1048576 })
            receipt = { size, type: detectType(head, part.filename) }
          } else fields[part.fieldname] = String(part.value ?? '').slice(0, 600)
        }

        const settings = await readDonateSettings(db)
        if (!settings.enabled) throw new AppError(403, 'DONATE_OFF', 'Donat hozir qabul qilinmaydi')
        const amount = Number(String(fields.amount ?? '').replace(/\D/g, ''))
        if (!Number.isInteger(amount) || amount < DONATE_MIN || amount > DONATE_MAX) {
          throw new AppError(400, 'DONATE_RANGE', `Summa ${DONATE_MIN} dan ${DONATE_MAX} gaça bölişi kerak`, { min: DONATE_MIN, max: DONATE_MAX })
        }
        if (!receipt) throw new AppError(400, 'RECEIPT_REQUIRED', 'Tölov çekini (rasm yoki PDF) biriktiring')
        if (!receipt.type || !RECEIPT_TYPES.has(receipt.type.ext) || !receipt.size) {
          throw new AppError(415, 'RECEIPT_TYPE', 'Çek rasm (JPG, PNG, WEBP, HEIC) yoki PDF bölişi kerak')
        }
        const card = liveCards(await readCards(db)).find((c) => c.id === fields.method)
        if (!card) throw new AppError(400, 'PAY_METHOD_OFF', 'Bu karta orqali tölov hozir qabul qilinmaydi', { method: fields.method })

        const [{ n }] = await db.select({ n: count() }).from(dn).where(and(eq(dn.userId, req.user.id), eq(dn.status, 'pending')))
        if (Number(n) >= DONATE_MAX_PENDING) throw new AppError(429, 'DONATE_PENDING', `Sizda ${DONATE_MAX_PENDING} ta tekşirilayotgan donat bor`, { max: DONATE_MAX_PENDING })

        const bytes = await readFile(storage.pathOf(tmpKey))
        const receiptHash = sha256(bytes)
        const [dup] = await db.select({ id: dn.id }).from(dn).where(eq(dn.receiptHash, receiptHash)).limit(1)
        if (dup) throw new AppError(409, 'RECEIPT_USED', 'Bu çek avval yuborilgan')

        let key = `donations/${id}.${receipt.type.ext}`
        if (vault) {
          await vault.put(key, bytes, receipt.type.mime)
          await storage.remove(tmpKey).catch(() => {})
          key = `${R2_MARK}${key}`
        } else await storage.putFile(key, storage.pathOf(tmpKey))

        const name = clean(fields.name, DONATE_NAME_MAX) || (req.user.isGuest ? null : clean(req.user.name, DONATE_NAME_MAX)) || null
        const message = clean(fields.message, DONATE_MESSAGE_MAX) || null
        const [row] = await db
          .insert(dn)
          .values({ id, userId: req.user.id, name, message, public: fields.public !== '0', amount, method: card.id, receiptKey: key, receiptMime: receipt.type.mime, receiptSize: receipt.size, receiptHash })
          .returning()

        const panel = config.appUrl ? `${config.appUrl}/admin#donations` : '/admin#donations'
        tellAdmins(
          [
            `💚 <b>Yangi donat</b> · ${esc(card.id.toUpperCase())}`,
            '',
            `<b>${fmtSom(amount)} söm</b>`,
            `👤 ${esc(name || req.user.name || req.user.email || req.user.id)}`,
            message && `💬 «${esc(message)}»`,
            '',
            `Çekni tekşiring: ${esc(panel)}`,
          ]
            .filter((x) => x !== null && x !== false)
            .join('\n'),
        ).catch((err) => req.log.warn({ err }, 'donations: bot notice failed'))

        reply.status(201)
        return { donation: { id: row.id, amount: row.amount, status: row.status, name: row.name, createdAt: row.createdAt } }
      } catch (err) {
        await storage.remove(tmpKey).catch(() => {})
        throw err
      }
    },
  )
}
