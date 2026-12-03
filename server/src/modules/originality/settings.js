// Originality suite settings: prices, free limits, size limits, models and the API price table used
// for the cost statistics. The defaults below are only the first values: the admin panel
// («Originallik») saves its own copy in admin_settings 'originality', and that copy wins.
import { eq } from 'drizzle-orm'
import { schema } from '../../db/index.js'

export const TOOLS = ['plagiarism', 'ai', 'humanize']

/**
 * per1000: coins per 1 000 words (rounded up to whole thousands is NOT done: the price is
 * proportional, at least `min`). freeDaily / premiumFreeDaily: checks a day that cost nothing
 * (premium = the account has bought coins at least once).
 */
export const DEFAULTS = {
  plagiarism: { enabled: true, per1000: 15, min: 5, freeDaily: 0, premiumFreeDaily: 0, maxWords: 15000, maxQueries: 40, maxPages: 20 },
  ai: { enabled: true, per1000: 5, min: 3, freeDaily: 3, premiumFreeDaily: 20, maxWords: 10000, model: '' },
  humanize: { enabled: true, per1000: 20, min: 5, freeDaily: 0, premiumFreeDaily: 0, maxWords: 8000, model: '' },
  pdf: { premiumOnly: true },
  retentionDays: 30,
  // USD, only for the admin's cost statistics
  apiPrices: {
    searchPer1000: 1,
    models: {
      'claude-haiku-5-5': { in: 0.1, out: 0.5 },
      'claude-sonnet-5-5': { in: 2, out: 10 },
      'claude-opus-5-5': { in: 4, out: 20 },
    },
  },
}

const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}
const num = (v, lo, hi, d) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}
const model = (v) => (typeof v === 'string' && /^[a-z0-9.-]{0,60}$/.test(v) ? v : '')

/** Any saved or sent object → complete, safe settings (unknown keys dropped, numbers clamped). */
export function normalize(raw = {}) {
  const d = DEFAULTS
  const tool = (name, extra) => {
    const r = raw?.[name] ?? {}
    const base = d[name]
    return {
      enabled: r.enabled === undefined ? base.enabled : Boolean(r.enabled),
      per1000: int(r.per1000, 0, 10_000, base.per1000),
      min: int(r.min, 0, 10_000, base.min),
      freeDaily: int(r.freeDaily, 0, 1000, base.freeDaily),
      premiumFreeDaily: int(r.premiumFreeDaily, 0, 1000, base.premiumFreeDaily),
      maxWords: int(r.maxWords, 100, 50_000, base.maxWords),
      ...extra(r, base),
    }
  }
  const prices = raw?.apiPrices ?? {}
  const models = {}
  for (const [k, v] of Object.entries({ ...d.apiPrices.models, ...(prices.models ?? {}) })) {
    if (!model(k)) continue
    models[k] = { in: num(v?.in, 0, 1000, 0), out: num(v?.out, 0, 1000, 0) }
  }
  return {
    plagiarism: tool('plagiarism', (r, b) => ({ maxQueries: int(r.maxQueries, 1, 200, b.maxQueries), maxPages: int(r.maxPages, 1, 60, b.maxPages) })),
    ai: tool('ai', (r) => ({ model: model(r.model) })),
    humanize: tool('humanize', (r) => ({ model: model(r.model) })),
    pdf: { premiumOnly: raw?.pdf?.premiumOnly === undefined ? d.pdf.premiumOnly : Boolean(raw.pdf.premiumOnly) },
    retentionDays: int(raw?.retentionDays, 1, 365, d.retentionDays),
    apiPrices: { searchPer1000: num(prices.searchPer1000, 0, 1000, d.apiPrices.searchPer1000), models },
  }
}

/** The price of one run: proportional to the words, at least `min`; 0 when per1000 is 0. */
export const priceOf = (tool, words) => (tool.per1000 > 0 ? Math.max(tool.min, Math.ceil((tool.per1000 * words) / 1000)) : 0)

/** USD a run cost us (search queries + model tokens), by the admin's price table. */
export function apiCostOf(prices, { queries = 0, model: m = '', tokensIn = 0, tokensOut = 0 }) {
  const p = prices.models[m] ?? Object.entries(prices.models).find(([k]) => m && m.startsWith(k))?.[1] ?? { in: 0, out: 0 }
  return (queries * prices.searchPer1000) / 1000 + (tokensIn * p.in + tokensOut * p.out) / 1e6
}

/** Reads and caches the settings (a few seconds), so every request does not hit the table. */
export function createSettings(db) {
  let cache = null
  let at = 0
  return {
    async get() {
      if (cache && Date.now() - at < 5000) return cache
      const [row] = await db.select().from(schema.adminSettings).where(eq(schema.adminSettings.key, 'originality')).limit(1)
      cache = normalize(row?.value ?? {})
      at = Date.now()
      return cache
    },
    async save(value) {
      const clean = normalize(value)
      await db
        .insert(schema.adminSettings)
        .values({ key: 'originality', value: clean, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.adminSettings.key, set: { value: clean, updatedAt: new Date() } })
      cache = clean
      at = Date.now()
      return clean
    },
  }
}
