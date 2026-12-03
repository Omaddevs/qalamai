// /api/v1/originality — the account's Originality suite.
//   GET    /status               which tools work, prices, free runs left today
//   POST   /reports              start a run (plagiarism | ai | humanize) → 202, runs in the background
//   GET    /reports              the account's reports (no text), newest first
//   GET    /reports/:id          one report with its text and result (poll while it runs)
//   GET    /reports/:id/pdf      the report as a PDF (premium when the admin says so)
//   DELETE /reports/:id          delete one (the text and result are wiped at once)
//   DELETE /reports              delete all
//   GET    /usage                totals by tool (Foydalanish tarixi)
// Admin side (inside the guarded admin scope): originalityAdminRoutes.
import { and, count, desc, eq, gte, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { AppError } from '../../lib/errors.js'
import { HUMANIZE_LANGS, STYLES } from './ai.js'
import { reportPdf } from './pdf.js'
import { TOOLS } from './settings.js'
import { summaryOf } from './service.js'

const ID = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^orr_[A-Za-z0-9]{8,32}$' } } }
const LANG = { type: 'string', pattern: '^[a-z]{2}(-[a-z]{4})?$' }

/** The full report for its owner. */
const fullOf = (r) => ({ ...summaryOf(r), options: r.options, input: r.input, result: r.status === 'done' ? r.result : null })

/** @param {import('fastify').FastifyInstance} app */
export default async function originalityRoutes(app) {
  const svc = app.ctx.originality
  app.addHook('preHandler', app.authenticate)
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('cache-control', 'private, no-store')
    return payload
  })

  app.get('/status', { schema: { tags: ['originality'], summary: 'Vositalar holati, narxlar, bepul limit' } }, (req) => svc.status(req.user))

  app.post(
    '/reports',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      bodyLimit: 1024 * 1024,
      schema: {
        tags: ['originality'],
        summary: 'Yangi tekşiruv (fon rejimida işlaydi)',
        body: {
          type: 'object',
          required: ['kind', 'text'],
          additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: TOOLS },
            text: { type: 'string', minLength: 1, maxLength: 400_000 },
            title: { type: 'string', maxLength: 200 },
            lang: LANG,
            options: {
              type: 'object',
              additionalProperties: false,
              properties: {
                style: { type: 'string', enum: STYLES },
                lang: { type: 'string', enum: HUMANIZE_LANGS },
                source: { type: 'string', enum: ['paste', 'file'] },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      if (req.user.isGuest) throw new AppError(403, 'REGISTER_REQUIRED', 'Avval röyxatdan öting')
      const { kind, text, title = '', lang = req.headers['x-lang'] ?? 'uz', options = {} } = req.body
      const res = await svc.create(req.user, { kind, text, title, lang: /^[a-z]{2}(-[a-z]{4})?$/.test(lang) ? lang : 'uz', options })
      return reply.status(202).send(res)
    },
  )

  app.get(
    '/reports',
    {
      schema: {
        tags: ['originality'],
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { kind: { type: 'string', enum: TOOLS }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 }, before: { type: 'string', format: 'date-time' } },
        },
      },
    },
    async (req) => ({ reports: await svc.list(req.user.id, req.query) }),
  )

  app.get('/reports/:id', { schema: { tags: ['originality'], params: ID } }, async (req) => ({ report: fullOf(await svc.get(req.user.id, req.params.id)) }))

  app.get('/reports/:id/pdf', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { tags: ['originality'], params: ID } }, async (req, reply) => {
    const row = await svc.get(req.user.id, req.params.id)
    if (row.status !== 'done' || !row.result) throw new AppError(409, 'REPORT_NOT_READY', 'Hisobot hali tayyor emas')
    const s = await svc.settings.get()
    if (s.pdf.premiumOnly && !req.user.coinsPurchasedAt) throw new AppError(403, 'PREMIUM_REQUIRED', 'PDF hisobot premium imkoniyat: bir marta coin sotib olganlarga oçiladi')
    const pdf = await reportPdf(row)
    const name = `qalamai-${row.kind}-${row.id.slice(4, 12)}.pdf`
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${name}"`).send(pdf)
  })

  app.delete('/reports/:id', { schema: { tags: ['originality'], params: ID } }, async (req) => {
    await svc.remove(req.user.id, req.params.id)
    return { ok: true }
  })

  app.delete('/reports', { schema: { tags: ['originality'] } }, async (req) => ({ ok: true, deleted: await svc.removeAll(req.user.id) }))

  app.get('/usage', { schema: { tags: ['originality'] } }, async (req) => ({ usage: await svc.usage(req.user.id) }))
}

/* ───────── admin ───────── */

/** @param {import('fastify').FastifyInstance} admin  the guarded admin scope */
export async function originalityAdminRoutes(admin, svc) {
  const { db } = admin.ctx
  const R = schema.originalityReports

  admin.get('/originality', { schema: { hide: true, querystring: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 365, default: 30 } } } } }, async (req) => {
    const since = new Date(Date.now() - req.query.days * 86_400_000)
    const where = gte(R.createdAt, since)
    const byKind = await db
      .select({
        kind: R.kind,
        runs: count(),
        done: sql`count(*) filter (where ${R.status} = 'done')`.mapWith(Number),
        failed: sql`count(*) filter (where ${R.status} = 'failed')`.mapWith(Number),
        active: sql`count(*) filter (where ${R.status} in ('queued','running'))`.mapWith(Number),
        free: sql`count(*) filter (where ${R.free})`.mapWith(Number),
        users: sql`count(distinct ${R.userId})`.mapWith(Number),
        words: sql`coalesce(sum(${R.words}), 0)`.mapWith(Number),
        coins: sql`coalesce(sum(case when ${R.refunded} or ${R.status} <> 'done' then 0 else ${R.cost} end), 0)`.mapWith(Number),
        refunded: sql`coalesce(sum(case when ${R.refunded} then ${R.cost} else 0 end), 0)`.mapWith(Number),
        queries: sql`coalesce(sum(${R.queries}), 0)`.mapWith(Number),
        tokensIn: sql`coalesce(sum(${R.tokensIn}), 0)`.mapWith(Number),
        tokensOut: sql`coalesce(sum(${R.tokensOut}), 0)`.mapWith(Number),
        apiUsd: sql`coalesce(sum(${R.apiCostMicros}), 0)::float / 1000000`.mapWith(Number),
        avgMs: sql`coalesce(avg(${R.durationMs}) filter (where ${R.status} = 'done'), 0)::int`.mapWith(Number),
        avgScore: sql`coalesce(avg(${R.score}) filter (where ${R.status} = 'done'), 0)::int`.mapWith(Number),
      })
      .from(R)
      .where(where)
      .groupBy(R.kind)
    const daily = await db
      .select({ day: sql`to_char(${R.createdAt} at time zone 'Asia/Tashkent', 'YYYY-MM-DD')`.as('day'), kind: R.kind, runs: count() })
      .from(R)
      .where(where)
      .groupBy(sql`1`, R.kind)
      .orderBy(sql`1`)
    const errors = await db.select({ code: R.errorCode, kind: R.kind, n: count() }).from(R).where(and(where, eq(R.status, 'failed'))).groupBy(R.errorCode, R.kind).orderBy(desc(count()))
    const recentFailures = await db
      .select({ id: R.id, kind: R.kind, code: R.errorCode, words: R.words, cost: R.cost, refunded: R.refunded, createdAt: R.createdAt, user: schema.users.name, email: schema.users.email })
      .from(R)
      .leftJoin(schema.users, eq(schema.users.id, R.userId))
      .where(and(where, eq(R.status, 'failed')))
      .orderBy(desc(R.createdAt))
      .limit(30)
    const cfg = admin.ctx.config
    return {
      settings: await svc.settings.get(),
      integrations: {
        search: svc.deps.search?.name ?? null,
        ai: Boolean(svc.deps.ai),
        aiModels: svc.deps.ai?.defaults ?? null,
        concurrency: cfg.originality?.concurrency ?? 2,
      },
      byKind,
      daily,
      errors,
      recentFailures,
    }
  })

  admin.put('/originality/settings', { schema: { hide: true, body: { type: 'object' } } }, async (req) => ({ settings: await svc.settings.save(req.body) }))
}
