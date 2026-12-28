// Admin panel «AI balans»: the Anthropic prepaid credit left, live.
//
// Anthropic has no API for the credit balance, so the admin types the balance the Console shows
// (Organization credits) once, after each top-up; from then on every Claude call this server makes
// is priced as it ends (lib/aiMeter.js → ai_usage) and subtracted. GET /ai-balance/stream pushes each
// call to the open panel. With ANTHROPIC_ADMIN_KEY set, Anthropic's own cost report (all keys of the
// organization, a few hours behind) is shown next to it as a check.
import Anthropic from '@anthropic-ai/sdk'
import { desc, gte, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { aiKeyWatch } from '../../lib/aiKeyWatch.js'

const { aiUsage, adminSettings } = schema
const KEY = 'aiBalance'
const OFFICIAL_TTL_MS = 10 * 60_000

const usd = (micros) => Math.round(Number(micros ?? 0)) / 1e6
const startOfDayUtc = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
const startOfMonthUtc = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))

const callRow = (r) => ({
  id: r.id,
  at: r.at,
  source: r.source,
  model: r.model,
  input: r.inputTokens,
  output: r.outputTokens,
  cacheRead: r.cacheReadTokens,
  cacheWrite: r.cacheWriteTokens,
  usd: usd(r.costMicros),
  ok: r.ok,
})

/** @param {import('fastify').FastifyInstance} admin */
export async function aiBalanceAdminRoutes(admin) {
  const { db, config, aiMeter } = admin.ctx

  const getAnchor = async () => (await db.select().from(adminSettings).where(sql`${adminSettings.key} = ${KEY}`).limit(1))[0]?.value ?? null
  const setAnchor = (value) =>
    db.insert(adminSettings).values({ key: KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt: new Date() } })

  const sumSince = async (from) => {
    const [r] = await db
      .select({ micros: sql`coalesce(sum(${aiUsage.costMicros}), 0)`, calls: sql`count(*)`, tokens: sql`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens} + ${aiUsage.cacheReadTokens} + ${aiUsage.cacheWriteTokens}), 0)` })
      .from(aiUsage)
      .where(gte(aiUsage.at, from))
    return { usd: usd(r.micros), calls: Number(r.calls), tokens: Number(r.tokens) }
  }

  /* Anthropic's own cost report, cached: it refreshes every few hours anyway */
  let official = { at: 0, value: null }
  async function officialCost() {
    const key = config.ai?.adminKey
    if (!key) return { connected: false }
    if (official.value && Date.now() - official.at < OFFICIAL_TTL_MS) return official.value
    try {
      const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 30_000 })
      const monthStart = startOfMonthUtc()
      let cents = 0
      let refreshedAt = null
      const page = await client.beta.organization.analytics.cost.list({ starting_at: monthStart.toISOString() })
      for await (const row of page) cents += Number(row.cost?.amount ?? 0)
      refreshedAt = page.data_refreshed_at ?? null
      official = { at: Date.now(), value: { connected: true, monthUsd: Math.round(cents) / 100, refreshedAt, checkedAt: new Date() } }
    } catch (err) {
      admin.log.warn({ err: { message: err?.message, status: err?.status } }, 'anthropic cost report failed')
      official = { at: Date.now() - OFFICIAL_TTL_MS + 60_000, value: { connected: true, error: err?.status === 401 || err?.status === 403 ? 'Admin kalit qabul qilinmadi' : 'Anthropic hisobotini olib bölmadi' } }
    }
    return official.value
  }

  async function summary() {
    const anchor = await getAnchor()
    const now = new Date()
    const since = anchor?.at ? new Date(anchor.at) : null
    const [spent, today, month, days, bySource, byModel, recent, off] = await Promise.all([
      since ? sumSince(since) : null,
      sumSince(startOfDayUtc(now)),
      sumSince(startOfMonthUtc(now)),
      db
        .select({ day: sql`to_char(date_trunc('day', ${aiUsage.at} at time zone 'UTC'), 'YYYY-MM-DD')`, micros: sql`sum(${aiUsage.costMicros})`, calls: sql`count(*)` })
        .from(aiUsage)
        .where(gte(aiUsage.at, new Date(startOfDayUtc(now).getTime() - 29 * 86_400_000)))
        .groupBy(sql`1`)
        .orderBy(sql`1`),
      db
        .select({ source: aiUsage.source, micros: sql`sum(${aiUsage.costMicros})`, calls: sql`count(*)` })
        .from(aiUsage)
        .where(gte(aiUsage.at, startOfMonthUtc(now)))
        .groupBy(aiUsage.source)
        .orderBy(desc(sql`2`)),
      db
        .select({ model: aiUsage.model, micros: sql`sum(${aiUsage.costMicros})`, calls: sql`count(*)` })
        .from(aiUsage)
        .where(gte(aiUsage.at, startOfMonthUtc(now)))
        .groupBy(aiUsage.model)
        .orderBy(desc(sql`2`)),
      db.select().from(aiUsage).orderBy(desc(aiUsage.id)).limit(30),
      officialCost(),
    ])
    return {
      anchor: anchor ? { usd: anchor.usd, at: anchor.at } : null,
      spentSinceAnchor: spent,
      remaining: anchor ? Math.round((anchor.usd - spent.usd) * 1e6) / 1e6 : null,
      today,
      month,
      days: days.map((d) => ({ day: d.day, usd: usd(d.micros), calls: Number(d.calls) })),
      bySource: bySource.map((s) => ({ source: s.source, usd: usd(s.micros), calls: Number(s.calls) })),
      byModel: byModel.map((s) => ({ model: s.model, usd: usd(s.micros), calls: Number(s.calls) })),
      recent: recent.map(callRow),
      official: off,
      aiOn: Boolean(config.ai),
      // 'key' (Anthropic refuses the key) or 'credit' (balance or spend limit used up), else null
      aiProblem: aiKeyWatch.problem,
      now,
    }
  }

  admin.get('/ai-balance', { schema: { hide: true } }, summary)

  // the balance the Console shows right now («Organization credits»); counting starts from this moment
  admin.put(
    '/ai-balance',
    {
      schema: {
        hide: true,
        body: { type: 'object', required: ['usd'], additionalProperties: false, properties: { usd: { type: 'number', minimum: 0, maximum: 1_000_000 } } },
      },
    },
    async (req) => {
      await setAnchor({ usd: Math.round(req.body.usd * 100) / 100, at: new Date().toISOString() })
      return summary()
    },
  )

  // every call as it ends, so the open panel moves without reloading
  admin.get('/ai-balance/stream', { schema: { hide: true } }, async (req, reply) => {
    reply.hijack()
    const res = reply.raw
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      // no-transform: the TLS proxy must not compress a stream that stays open (each one held a
      // compressor's buffers until the proxy ran out of memory)
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    res.flushHeaders?.()
    const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`)
    const onUsage = (row) => send({ type: 'call', call: callRow(row) })
    aiMeter?.events.on('usage', onUsage)
    const ping = setInterval(() => send({ type: 'ping' }), 20_000)
    const age = setTimeout(() => res.end(), 30 * 60_000)
    const stop = () => {
      clearInterval(ping)
      clearTimeout(age)
      aiMeter?.events.off('usage', onUsage)
    }
    req.raw.on('close', stop)
    res.on('close', stop)
    send({ type: 'hello' })
  })
}
