// Originality suite: the runs (plagiarism check, AI-writing estimate, Humanizer), their background
// queue, the coins and the reports.
//
// Money: the price is taken when the run is accepted (ref "orig:<id>", so it is taken once) and
// given back automatically when the run fails or is interrupted — the user only pays for a finished
// report. A run within the day's free limit costs nothing.
//
// Privacy: only the text reaches the server (documents are read in the browser). The text and the
// report are kept for the owner only, until they delete it or `retentionDays` pass; then the
// content is wiped and only the numbers stay (admin statistics).
import { and, count, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { AppError, notFound } from '../../lib/errors.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import { OriginalityAiError, createOriginalityAi } from './ai.js'
import { SearchError, createSearch, fetchPageText } from './search.js'
import { apiCostOf, createSettings, priceOf } from './settings.js'
import { compare, countWords, normWords, paragraphsOf, pickQueries, shingles, splitSentences, writingStats, lostKeepers } from './text.js'

const { originalityReports: reports } = schema

export const MIN_WORDS = { plagiarism: 30, ai: 50, humanize: 5 }
export const MAX_ACTIVE = 2 // runs one account may have waiting or running at once
const PAGE_TEXT_MAX = 400_000
const CHUNK_WORDS = 900
const PARAGRAPHS_MAX = 40
const DAY = 86_400_000
const TZ_OFFSET = 5 * 3_600_000 // Asia/Tashkent: the free limits start again at local midnight

/** Start of today in Tashkent. */
export const dayStart = (now = Date.now()) => new Date(Math.floor((now + TZ_OFFSET) / DAY) * DAY - TZ_OFFSET)

/** Run `fn` over items, `limit` at a time, keeping the order of the answers. */
async function pool(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i], i)
      }
    }),
  )
  return out
}

/** Paragraphs joined pairwise until at most `max` are left (the AI estimate scores each one). */
function fitParagraphs(paras, max) {
  let list = paras
  while (list.length > max) {
    const merged = []
    for (let i = 0; i < list.length; i += 2) merged.push(list[i + 1] ? `${list[i]} ${list[i + 1]}` : list[i])
    list = merged
  }
  return list
}

/** Text cut at paragraph ends into pieces of about `size` words (a huge paragraph is its own piece). */
export function chunksOf(text, size = CHUNK_WORDS) {
  const paras = String(text).replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const out = []
  let cur = []
  let n = 0
  for (const p of paras) {
    const w = countWords(p)
    if (cur.length && n + w > size) {
      out.push(cur.join('\n\n'))
      cur = []
      n = 0
    }
    cur.push(p)
    n += w
  }
  if (cur.length) out.push(cur.join('\n\n'))
  return out
}

const usageIn = (u) => (u?.input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0)

/** A row as the list shows it (no text, no report). */
export const summaryOf = (r) => ({
  id: r.id,
  kind: r.kind,
  status: r.status,
  title: r.title,
  lang: r.lang,
  words: r.words,
  score: r.score,
  progress: r.progress,
  stage: r.stage,
  cost: r.refunded ? 0 : r.cost,
  free: r.free,
  refunded: r.refunded,
  errorCode: r.errorCode,
  createdAt: r.createdAt,
  finishedAt: r.finishedAt,
  expiresAt: r.expiresAt,
})

/**
 * @param {{ db, coins, config, log, aiMeter?, deps?: { ai?, search?, fetchPage? } }} o
 */
export function createOriginalityService({ db, coins, config, log, aiMeter = null }) {
  const settings = createSettings(db)
  const deps = {
    ai: config.ai ? createOriginalityAi(config.ai, { meter: aiMeter }) : null,
    search: createSearch(config.originality?.search ?? null, { log }),
    fetchPage: fetchPageText,
  }
  const concurrency = config.originality?.concurrency ?? 2
  const queue = []
  const controllers = new Map()
  let running = 0
  let closed = false

  /* ───────── availability and prices ───────── */

  // after the search account ran dry, new plagiarism runs are turned away for a while instead of
  // charging coins, searching for a minute and failing (Serper at -7 credits, 2026-12-14…16)
  const QUOTA_PAUSE_MS = 10 * 60_000
  let quotaUntil = 0
  // …and the account is looked at before anyone starts (only a provider without a fallback tells its
  // credit): too little for one check → the tool shows «not working for now» and no run starts; once it
  // is topped up the tool opens by itself within a couple of minutes
  const MIN_CREDIT = 25 // one check asks up to about this many questions
  let dry = false
  let hadCredit = false // seen with credit since the start: a restart with an empty account is not news
  let creditAt = 0
  let asking = null
  function checkCredit() {
    if (!deps.search?.credit || Date.now() - creditAt < (dry ? 2 : 10) * 60_000) return asking
    creditAt = Date.now()
    asking = deps.search
      .credit()
      .then((left) => {
        if (left == null) return
        const was = dry
        dry = left < MIN_CREDIT
        if (!dry) quotaUntil = 0
        if (dry && !was && hadCredit) log?.error({ left }, 'Plagiat tekşiruvi yopildi: qidiruv API (serper.dev) krediti tugayapti') // the bot's admins hear it once
        else if (dry !== was) log?.warn({ left }, dry ? 'originality search: no credit, plagiarism check closed' : 'originality search: credit is back')
        hadCredit = !dry
      })
      .catch(() => {}) // can't tell: leave it as it was
      .finally(() => {
        asking = null
      })
    return asking
  }
  const searchPaused = () => dry || Date.now() < quotaUntil
  const ready = (kind) => (kind === 'plagiarism' ? Boolean(deps.search) && !searchPaused() : Boolean(deps.ai))

  async function freeUsed(userId, kind) {
    const [row] = await db
      .select({ n: count() })
      .from(reports)
      .where(and(eq(reports.userId, userId), eq(reports.kind, kind), eq(reports.free, true), gte(reports.createdAt, dayStart())))
    return Number(row?.n ?? 0)
  }

  /** What the account sees: which tools work, their prices, free runs left today. */
  async function status(user) {
    await checkCredit()
    const s = await settings.get()
    const premium = Boolean(user.coinsPurchasedAt)
    const tools = {}
    for (const kind of ['plagiarism', 'ai', 'humanize']) {
      const t = s[kind]
      const limit = premium ? t.premiumFreeDaily : t.freeDaily
      tools[kind] = {
        enabled: t.enabled,
        ready: ready(kind),
        per1000: t.per1000,
        min: t.min,
        maxWords: t.maxWords,
        minWords: MIN_WORDS[kind],
        freeDaily: limit,
        freeLeft: Math.max(0, limit - (limit ? await freeUsed(user.id, kind) : 0)),
      }
    }
    return { tools, provider: deps.search?.name ?? null, premium, pdfPremiumOnly: s.pdf.premiumOnly, retentionDays: s.retentionDays }
  }

  /* ───────── a new run ───────── */

  async function create(user, { kind, text, title = '', lang = 'uz', options = {} }) {
    const s = await settings.get()
    const t = s[kind]
    if (!t?.enabled) throw new AppError(403, 'TOOL_OFF', 'Bu vosita hozirça öçirilgan')
    if (kind === 'plagiarism') await checkCredit()
    if (kind === 'plagiarism' && deps.search && searchPaused()) throw new AppError(503, 'SEARCH_QUOTA', 'Qidiruv xizmatining limiti tugadi. Birozdan keyin qayta urinib köring.')
    if (!ready(kind)) throw new AppError(503, kind === 'plagiarism' ? 'SEARCH_OFF' : 'AI_OFF', kind === 'plagiarism' ? 'Plagiat tekşiruvi hozirça ulanmagan (qidiruv API kaliti yöq)' : 'AI hozirça ulanmagan')
    const body = String(text ?? '').replace(/\u0000/g, '').trim()
    const words = countWords(body)
    if (words < MIN_WORDS[kind]) throw new AppError(400, 'TEXT_TOO_SHORT', `Matn juda qisqa: kamida ${MIN_WORDS[kind]} söz kerak`, { min: MIN_WORDS[kind] })
    if (words > t.maxWords) throw new AppError(413, 'TEXT_TOO_LONG', `Matn juda uzun: eñ köpi ${t.maxWords} söz`, { max: t.maxWords })

    const [active] = await db.select({ n: count() }).from(reports).where(and(eq(reports.userId, user.id), inArray(reports.status, ['queued', 'running'])))
    if (Number(active?.n ?? 0) >= MAX_ACTIVE) throw new AppError(429, 'TOO_MANY_RUNS', 'Oldingi tekşiruvlar tugaşini kuting')

    const premium = Boolean(user.coinsPurchasedAt)
    const limit = premium ? t.premiumFreeDaily : t.freeDaily
    const free = limit > 0 && (await freeUsed(user.id, kind)) < limit
    const price = free ? 0 : priceOf(t, words)

    const id = newId(ID_PREFIX.originality)
    const now = new Date()
    const [row] = await db
      .insert(reports)
      .values({
        id,
        userId: user.id,
        kind,
        title: String(title || '').slice(0, 200),
        lang,
        options,
        words,
        input: body,
        free: free || price === 0,
        cost: price,
        stage: 'queued',
        provider: kind === 'plagiarism' ? deps.search?.name ?? null : null,
        expiresAt: new Date(now.getTime() + s.retentionDays * DAY),
      })
      .returning()

    let balance = null
    if (price > 0) {
      try {
        const paid = await coins.spend(user, `originality:${kind}`, { price, ref: `orig:${id}`, meta: { words, report: id } })
        balance = paid.balance
      } catch (err) {
        await db.delete(reports).where(eq(reports.id, id))
        throw err
      }
    }
    enqueue(id)
    return { report: summaryOf(row), balance }
  }

  /* ───────── the queue ───────── */

  function enqueue(id) {
    if (closed) return
    queue.push(id)
    pump()
  }

  function pump() {
    while (!closed && running < concurrency && queue.length) {
      const id = queue.shift()
      running++
      run(id)
        .catch((err) => log?.error({ err, id }, 'originality run crashed'))
        .finally(() => {
          running--
          pump()
        })
    }
  }

  async function run(id) {
    const [row] = await db.select().from(reports).where(eq(reports.id, id)).limit(1)
    if (!row || row.deletedAt || row.status === 'done' || row.status === 'failed') return
    const started = Date.now()
    const abort = new AbortController()
    controllers.set(id, abort)
    await db.update(reports).set({ status: 'running', stage: 'start', progress: 2 }).where(eq(reports.id, id))

    let lastWrite = 0
    const progress = async (pct, stage, force = false) => {
      if (!force && Date.now() - lastWrite < 700) return
      lastWrite = Date.now()
      await db.update(reports).set({ progress: Math.max(2, Math.min(99, Math.round(pct))), stage }).where(eq(reports.id, id)).catch(() => {})
    }
    const meter = { queries: 0, tokensIn: 0, tokensOut: 0, model: null }

    try {
      const s = await settings.get()
      const work = { plagiarism: runPlagiarism, ai: runDetect, humanize: runHumanize }[row.kind]
      const { result, score } = await work(row, s, { progress, meter, signal: abort.signal })
      const apiCost = apiCostOf(s.apiPrices, meter)
      const [cur] = await db.select({ deletedAt: reports.deletedAt }).from(reports).where(eq(reports.id, id)).limit(1)
      await db
        .update(reports)
        .set({
          status: 'done',
          stage: 'done',
          progress: 100,
          // deleted while it ran: keep only the numbers
          result: cur?.deletedAt ? null : result,
          score: score ?? null,
          model: meter.model,
          queries: meter.queries,
          tokensIn: meter.tokensIn,
          tokensOut: meter.tokensOut,
          apiCostMicros: Math.round(apiCost * 1e6),
          durationMs: Date.now() - started,
          finishedAt: new Date(),
        })
        .where(eq(reports.id, id))
      log?.info({ id, kind: row.kind, words: row.words, ms: Date.now() - started, ...meter }, 'originality done')
    } catch (err) {
      const code = closed ? 'INTERRUPTED' : err instanceof SearchError || err instanceof OriginalityAiError ? err.code : 'FAILED'
      if (!closed) log?.error({ err, id, kind: row.kind }, 'originality failed')
      let refunded = false
      // stopped because the owner deleted it: the work was asked for, so nothing is given back
      const [cur] = await db.select({ deletedAt: reports.deletedAt }).from(reports).where(eq(reports.id, id)).limit(1)
      if (row.cost > 0 && !closed && !cur?.deletedAt) {
        refunded = Boolean(await coins.refund({ id: row.userId }, `orig:${id}`).catch((e) => log?.error({ err: e, id }, 'originality refund failed')))
      }
      if (!closed) {
        const apiCost = apiCostOf((await settings.get()).apiPrices, meter)
        await db
          .update(reports)
          .set({ status: 'failed', stage: 'failed', errorCode: code, refunded, model: meter.model, queries: meter.queries, tokensIn: meter.tokensIn, tokensOut: meter.tokensOut, apiCostMicros: Math.round(apiCost * 1e6), durationMs: Date.now() - started, finishedAt: new Date() })
          .where(eq(reports.id, id))
      }
    } finally {
      controllers.delete(id)
    }
  }

  /* ───────── plagiarism ───────── */

  async function runPlagiarism(row, s, { progress, meter, signal }) {
    const t = s.plagiarism
    const sentences = splitSentences(row.input)
    const budget = Math.min(t.maxQueries, Math.max(5, Math.ceil(row.words / 40)))
    const queries = pickQueries(sentences, budget)
    const found = new Map() // url → { title, hits, snippets }
    let failed = 0
    let lastErr = null
    let done = 0
    await progress(5, 'search', true)
    await pool(queries, 4, async ({ q }) => {
      if (signal.aborted) return
      try {
        meter.queries++
        const items = await deps.search.search(q, { lang: row.lang, signal })
        for (const it of items) {
          const cur = found.get(it.url) ?? { title: it.title, hits: 0, snippets: [] }
          cur.hits++
          if (it.snippet) cur.snippets.push(it.snippet)
          found.set(it.url, cur)
        }
      } catch (err) {
        failed++
        lastErr = err
        // a wrong key or an empty account fails every query: stop at once
        if (err instanceof SearchError && err.code === 'SEARCH_QUOTA') {
          quotaUntil = Date.now() + QUOTA_PAUSE_MS
          creditAt = 0
        }
        if (err instanceof SearchError && (err.code === 'SEARCH_KEY' || err.code === 'SEARCH_QUOTA')) throw err
      }
      done++
      await progress(5 + (done / queries.length) * 50, 'search')
    })
    if (queries.length && failed === queries.length) throw lastErr instanceof SearchError ? lastErr : new SearchError('SEARCH_FAILED', 'Qidiruv işlamadi')
    if (signal.aborted) throw new Error('aborted')

    const ranked = [...found.entries()].sort((a, b) => b[1].hits - a[1].hits)
    const toRead = ranked.slice(0, t.maxPages)
    let read = 0
    let fetched = 0
    await progress(58, 'read', true)
    const texts = await pool(toRead, 5, async ([url]) => {
      const text = signal.aborted ? null : await deps.fetchPage(url, { signal }).catch(() => null)
      read++
      if (text) fetched++
      await progress(58 + (read / Math.max(1, toRead.length)) * 32, 'read')
      return text
    })

    await progress(92, 'compare', true)
    const sources = ranked.map(([url, info], k) => {
      const phrases = new Set()
      const page = k < texts.length ? texts[k] : null
      if (page) shingles(normWords(page.slice(0, PAGE_TEXT_MAX)), undefined, phrases)
      for (const sn of info.snippets) shingles(normWords(sn), undefined, phrases)
      return { url, title: info.title, phrases, via: page ? 'page' : 'snippet' }
    })
    const cmp = compare(sentences, sources)
    const result = {
      ...cmp,
      provider: deps.search.name,
      searched: queries.length,
      searchFailed: failed,
      found: found.size,
      pagesRead: fetched,
      excludeNote: cmp.excludedWords > 0,
    }
    return { result, score: Math.round(cmp.similarity) }
  }

  /* ───────── AI-writing estimate ───────── */

  async function runDetect(row, s, { progress, meter, signal }) {
    const paras = fitParagraphs(paragraphsOf(row.input, { max: 10_000 }), PARAGRAPHS_MAX)
    await progress(15, 'analyze', true)
    const model = s.ai.model || deps.ai.defaults.detect
    const { result, model: used, usage } = await deps.ai.detect(paras, { lang: row.lang, model }, signal)
    meter.model = used
    meter.tokensIn += usageIn(usage)
    meter.tokensOut += usage?.output_tokens ?? 0
    await progress(90, 'compare', true)
    const items = paras.map((t, i) => ({ t, w: countWords(t), ai: result.paragraphs[i]?.ai ?? null, why: result.paragraphs[i]?.why ?? '' }))
    const scored = items.filter((x) => x.ai != null)
    const totalW = scored.reduce((a, x) => a + x.w, 0) || 1
    const ai = Math.round(scored.reduce((a, x) => a + x.ai * x.w, 0) / totalW)
    return {
      score: ai,
      result: {
        ai,
        human: 100 - ai,
        band: ai >= 70 ? 'ai' : ai <= 30 ? 'human' : 'mixed',
        // never "high": these estimates can be wrong, short texts more so
        confidence: row.words < 150 ? 'low' : 'medium',
        paragraphs: items,
        summary: result.summary,
        signals: result.signals,
        stats: writingStats(row.input),
      },
    }
  }

  /* ───────── Humanizer ───────── */

  async function runHumanize(row, s, { progress, meter, signal }) {
    const style = row.options?.style ?? 'natural'
    const lang = row.options?.lang ?? row.lang
    const chunks = chunksOf(row.input)
    const model = s.humanize.model || deps.ai.defaults.humanize
    const out = []
    await progress(8, 'rewrite', true)
    for (let i = 0; i < chunks.length; i++) {
      const res = await deps.ai.humanize(chunks[i], { style, lang, model }, signal)
      meter.model = res.model
      meter.tokensIn += usageIn(res.usage)
      meter.tokensOut += res.usage?.output_tokens ?? 0
      out.push(res.text)
      await progress(8 + ((i + 1) / chunks.length) * 88, 'rewrite', true)
    }
    const text = out.join('\n\n')
    return { result: { text, style, lang, words: countWords(text), lost: lostKeepers(row.input, text) }, score: null }
  }

  /* ───────── reading and deleting ───────── */

  const own = (userId, id) => and(eq(reports.id, id), eq(reports.userId, userId), isNull(reports.deletedAt))

  async function get(userId, id) {
    const [row] = await db.select().from(reports).where(own(userId, id)).limit(1)
    if (!row) throw notFound('Hisobot topilmadi')
    return row
  }

  async function list(userId, { kind = null, limit = 50, before = null } = {}) {
    const where = [eq(reports.userId, userId), isNull(reports.deletedAt)]
    if (kind) where.push(eq(reports.kind, kind))
    if (before) where.push(lt(reports.createdAt, new Date(before)))
    const rows = await db
      .select({
        id: reports.id, kind: reports.kind, status: reports.status, title: reports.title, lang: reports.lang, words: reports.words, score: reports.score,
        progress: reports.progress, stage: reports.stage, cost: reports.cost, free: reports.free, refunded: reports.refunded, errorCode: reports.errorCode,
        createdAt: reports.createdAt, finishedAt: reports.finishedAt, expiresAt: reports.expiresAt,
      })
      .from(reports)
      .where(and(...where))
      .orderBy(desc(reports.createdAt))
      .limit(limit)
    return rows.map(summaryOf)
  }

  /** Totals for «Foydalanish tarixi»: runs and coins by tool, all time and this month. */
  async function usage(userId) {
    const month = new Date(dayStart().getTime())
    month.setUTCDate(1)
    const rows = await db
      .select({
        kind: reports.kind,
        runs: count(),
        words: sql`coalesce(sum(${reports.words}), 0)`.mapWith(Number),
        coins: sql`coalesce(sum(case when ${reports.refunded} then 0 else ${reports.cost} end), 0)`.mapWith(Number),
        month: sql`count(*) filter (where ${reports.createdAt} >= ${month})`.mapWith(Number),
      })
      .from(reports)
      .where(and(eq(reports.userId, userId), eq(reports.status, 'done')))
      .groupBy(reports.kind)
    return rows
  }

  /** Wipes the content (the owner's delete, or expiry) and keeps the numbers. */
  const wipe = { input: null, result: null, title: '', options: {}, deletedAt: new Date() }

  async function remove(userId, id) {
    const [row] = await db.update(reports).set({ ...wipe, deletedAt: new Date() }).where(own(userId, id)).returning({ id: reports.id, status: reports.status })
    if (!row) throw notFound('Hisobot topilmadi')
    controllers.get(id)?.abort()
  }

  async function removeAll(userId) {
    const rows = await db.update(reports).set({ ...wipe, deletedAt: new Date() }).where(and(eq(reports.userId, userId), isNull(reports.deletedAt))).returning({ id: reports.id })
    for (const r of rows) controllers.get(r.id)?.abort()
    return rows.length
  }

  async function purge() {
    const rows = await db
      .update(reports)
      .set({ ...wipe, deletedAt: new Date() })
      .where(and(isNull(reports.deletedAt), lt(reports.expiresAt, new Date()), inArray(reports.status, ['done', 'failed'])))
      .returning({ id: reports.id })
    if (rows.length) log?.info({ n: rows.length }, 'originality: expired reports wiped')
    return rows.length
  }

  /** After a restart: runs that were waiting or running start again (their text is kept). */
  async function recover() {
    const rows = await db.select({ id: reports.id }).from(reports).where(and(inArray(reports.status, ['queued', 'running']), isNull(reports.deletedAt))).orderBy(reports.createdAt)
    if (rows.length) {
      await db.update(reports).set({ status: 'queued', stage: 'queued', progress: 0 }).where(inArray(reports.id, rows.map((r) => r.id)))
      for (const r of rows) enqueue(r.id)
      log?.info({ n: rows.length }, 'originality: unfinished runs queued again')
    }
  }

  return {
    deps,
    settings,
    status,
    /** Lifts the pause after an empty search account (tests; after topping the account up it lifts itself). */
    clearQuota: () => {
      quotaUntil = 0
      dry = false
      creditAt = 0
    },
    create,
    get,
    list,
    usage,
    remove,
    removeAll,
    purge,
    recover,
    /** Resolves when nothing is queued or running (tests). */
    async idle() {
      while (running || queue.length) await new Promise((r) => setTimeout(r, 20))
    },
    close() {
      closed = true
      queue.length = 0
      for (const c of controllers.values()) c.abort()
    },
  }
}

