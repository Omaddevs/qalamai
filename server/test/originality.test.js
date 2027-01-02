// Originality suite: the text functions (pure) and the API end to end with stand-ins for the
// search API, the web pages and Claude — no paid calls, no network.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { client, startServer } from './helpers.js'
import { compare, countWords, lostKeepers, normWords, pickQueries, shingles, splitSentences, writingStats } from '../src/modules/originality/text.js'
import { cleanDetect, parseJson } from '../src/modules/originality/ai.js'
import { normalize, priceOf } from '../src/modules/originality/settings.js'
import { chunksOf } from '../src/modules/originality/service.js'

const COPIED = 'Raqamli iqtisodiyot zamonaviy jamiyat taraqqiyotining eng muhim yönalişlaridan biri hisoblanadi va davlat siyosatida ustuvor öringa ega.'
const OWN = 'Men bu işda Samarqand viloyatidagi kiçik bizneslar tajribasini özim söroqnoma orqali örgandim hamda natijalarni jadvalga kiritdim.'
const TEXT = `${COPIED} ${OWN}\n\nUşbu bölimda asosiy tuşunçalar keltiriladi. ${COPIED.replace('Raqamli', 'Elektron')}\n\nFoydalanilgan adabiyotlar\n\nKarimov A. Iqtisodiyot asoslari. Toşkent, 2019.`

describe('text', () => {
  test('old and new Uzbek spellings compare equal', () => {
    assert.deepEqual(normWords('Özbekiston yönaliş'), normWords("Oʻzbekiston yo'nalish"))
  })

  test('sentences, paragraphs and the references section', () => {
    const s = splitSentences(TEXT)
    assert.equal(s[0].t, COPIED)
    assert.equal(s[0].p, 0)
    assert.ok(s.find((x) => x.t.startsWith('Karimov')).biblio)
    assert.ok(!s[0].biblio)
  })

  test('queries are spread over the text and skip short sentences', () => {
    const q = pickQueries(splitSentences(TEXT), 10)
    assert.ok(q.length >= 2)
    assert.ok(q.every((x) => x.q.split(' ').length <= 14))
  })

  test('compare: copied, partly similar, own, and references not counted', () => {
    const sentences = splitSentences(TEXT)
    // the source has the sentence in the old spelling
    const page = "Raqamli iqtisodiyot zamonaviy jamiyat taraqqiyotining eng muhim yo'nalishlaridan biri hisoblanadi va davlat siyosatida ustuvor o'ringa ega."
    const res = compare(sentences, [{ url: 'https://a.uz/x', title: 'A', phrases: shingles(normWords(page)), via: 'page' }])
    assert.equal(res.sentences[0].m, 'match')
    assert.equal(res.sentences[0].s, 0)
    assert.equal(res.sentences[1].m, undefined, 'own sentence')
    assert.ok(res.sentences.find((x) => x.t.startsWith('Elektron')).m, 'reworded sentence still found')
    assert.ok(res.excludedWords > 0)
    assert.ok(res.similarity > 20 && res.similarity < 80, String(res.similarity))
    assert.equal(res.sources[0].url, 'https://a.uz/x')
  })

  test('no sources: 0 %', () => {
    const res = compare(splitSentences(TEXT), [])
    assert.equal(res.similarity, 0)
    assert.deepEqual(res.sources, [])
  })

  test('a rewrite that drops a citation or a number is caught', () => {
    const before = 'Bu natija [3] da keltirilgan (Karimov, 2019). Ösiş 12,5% ni taşkil etdi.'
    assert.deepEqual(lostKeepers(before, before), [])
    const lost = lostKeepers(before, 'Bu natija adabiyotlarda keltirilgan. Ösiş 12,5 % ni taşkil etdi.')
    assert.ok(lost.includes('[3]'))
    assert.ok(lost.includes('(Karimov, 2019)'))
    assert.ok(!lost.includes('12,5%'), 'a space before % is fine')
  })

  test('writing statistics and chunks', () => {
    const st = writingStats(TEXT)
    assert.ok(st.sentences > 3 && st.lexical > 0)
    const long = Array.from({ length: 30 }, (_, i) => `Paragraf ${i} ${'söz '.repeat(80)}`).join('\n\n')
    const chunks = chunksOf(long, 900)
    assert.ok(chunks.length > 1 && chunks.every((c) => countWords(c) <= 900))
    assert.equal(chunks.join('\n\n'), long.split('\n\n').map((p) => p.trim()).join('\n\n'))
  })

  test('model answers are cleaned', () => {
    const j = parseJson('Mana: ```json\n{"paragraphs":[{"i":1,"ai":140,"why":"x"},{"i":2,"ai":20}],"summary":"s"}\n```')
    const d = cleanDetect(j, 2)
    assert.equal(d.paragraphs[0].ai, 100)
    assert.equal(cleanDetect({ paragraphs: [] }, 4), null)
  })

  test('settings are clamped and prices proportional', () => {
    const s = normalize({ plagiarism: { per1000: -5, maxQueries: 9999 }, ai: { model: 'bad model!' }, retentionDays: 0 })
    assert.equal(s.plagiarism.per1000, 0)
    assert.equal(s.plagiarism.maxQueries, 200)
    assert.equal(s.ai.model, '')
    assert.equal(s.retentionDays, 1)
    assert.equal(priceOf({ per1000: 15, min: 5 }, 100), 5)
    assert.equal(priceOf({ per1000: 15, min: 5 }, 2000), 30)
  })
})

/* ───────── API ───────── */

let srv
before(async () => {
  srv = await startServer()
})
after(() => srv?.close())

async function member() {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `o${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Test' } })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { c, user: r.body.user }
}

const svc = () => srv.app.ctx.originality
const balance = async (c) => (await c.req('GET', '/api/v1/coins')).body.balance

async function finished(c, id) {
  await svc().idle()
  return (await c.req('GET', `/api/v1/originality/reports/${id}`)).body.report
}

function fakes({ searchFails = null } = {}) {
  const calls = { search: 0, ai: 0 }
  svc().deps.search = {
    name: 'fake',
    async search(q) {
      calls.search++
      if (searchFails) {
        const { SearchError } = await import('../src/modules/originality/search.js')
        throw new SearchError(searchFails, 'x')
      }
      return [{ url: 'https://ref.uz/raqamli', title: 'Referat: raqamli iqtisodiyot', snippet: q }]
    },
  }
  svc().deps.fetchPage = async (url) => (url === 'https://ref.uz/raqamli' ? `<p>${COPIED}</p>` : null)
  svc().deps.ai = {
    defaults: { detect: 'claude-haiku-5-5', humanize: 'claude-haiku-5-5' },
    async detect(paras) {
      calls.ai++
      return { model: 'claude-haiku-5-5', usage: { input_tokens: 1000, output_tokens: 200 }, result: { paragraphs: paras.map((_, i) => ({ ai: i ? 20 : 90, why: 'test' })), summary: 'ok', signals: ['bir xil ritm'] } }
    },
    async humanize(chunk) {
      calls.ai++
      return { model: 'claude-haiku-5-5', usage: { input_tokens: 500, output_tokens: 500 }, text: chunk.replace('[3]', '') }
    },
  }
  return calls
}

describe('Originality API', () => {
  test('status shows tools, prices and free runs', async () => {
    fakes()
    const { c } = await member()
    const r = await c.req('GET', '/api/v1/originality/status')
    assert.equal(r.status, 200)
    assert.equal(r.body.tools.plagiarism.ready, true)
    assert.equal(r.body.tools.ai.freeLeft, 3)
  })

  test('plagiarism: coins taken once, sources found, report private', async () => {
    fakes()
    const { c } = await member()
    const before = await balance(c)
    const start = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: TEXT, title: 'Kurs işi' } })
    assert.equal(start.status, 202, JSON.stringify(start.body))
    assert.equal(start.body.report.cost, 5)
    assert.equal(await balance(c), before - 5)
    const rep = await finished(c, start.body.report.id)
    assert.equal(rep.status, 'done')
    assert.ok(rep.score > 0)
    assert.equal(rep.result.sources[0].url, 'https://ref.uz/raqamli')
    assert.equal(rep.result.sentences[0].m, 'match')

    // another account can't see it
    const { c: other } = await member()
    assert.equal((await other.req('GET', `/api/v1/originality/reports/${rep.id}`)).status, 404)
    assert.equal((await other.req('DELETE', `/api/v1/originality/reports/${rep.id}`)).status, 404)

    const list = await c.req('GET', '/api/v1/originality/reports')
    assert.equal(list.body.reports[0].id, rep.id)
    assert.equal(list.body.reports[0].input, undefined)
  })

  test('a failed check gives the coins back', async () => {
    fakes({ searchFails: 'SEARCH_QUOTA' })
    const { c } = await member()
    const before = await balance(c)
    const start = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: TEXT } })
    assert.equal(start.status, 202)
    const rep = await finished(c, start.body.report.id)
    assert.equal(rep.status, 'failed')
    assert.equal(rep.errorCode, 'SEARCH_QUOTA')
    assert.equal(rep.refunded, true)
    assert.equal(await balance(c), before)
    // the account ran dry: the next run is turned away at once, before any coins are taken
    const again = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: TEXT } })
    assert.equal(again.status, 503)
    assert.equal(again.body.error.code, 'SEARCH_QUOTA')
    assert.equal(await balance(c), before)
    svc().clearQuota()
  })

  test('an empty search account closes the tool before anyone starts; a top-up opens it again', async () => {
    const calls = fakes()
    let left = -7
    svc().deps.search.credit = async () => left
    svc().clearQuota()
    const { c } = await member()
    const before = await balance(c)
    const tool = async () => (await c.req('GET', '/api/v1/originality/status')).body.tools
    assert.equal((await tool()).plagiarism.ready, false)
    assert.equal((await tool()).ai.ready, true, 'the other tools stay open')
    const r = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: TEXT } })
    assert.equal(r.status, 503)
    assert.equal(r.body.error.code, 'SEARCH_QUOTA')
    assert.equal(calls.search, 0)
    assert.equal(await balance(c), before)

    left = 2500
    assert.equal((await tool()).plagiarism.ready, false, 'not asked again at once')
    const now = Date.now
    Date.now = () => now() + 3 * 60_000
    try {
      assert.equal((await tool()).plagiarism.ready, true)
    } finally {
      Date.now = now
    }
    svc().deps.search.credit = async () => { throw new Error('offline') }
    svc().clearQuota()
    assert.equal((await tool()).plagiarism.ready, true, 'an answer that never came closes nothing')
    svc().clearQuota()
  })

  test('Serper «Not enough credits» (HTTP 400) counts as the quota, not a broken search', async () => {
    const { createSearch, SearchError } = await import('../src/modules/originality/search.js')
    const s = createSearch({ provider: 'serper', key: 'k' }, { fetchImpl: async () => new Response(JSON.stringify({ message: 'Not enough credits', statusCode: 400 }), { status: 400 }) })
    await assert.rejects(s.search('salom dunyo'), (e) => e instanceof SearchError && e.code === 'SEARCH_QUOTA')
    const bad = createSearch({ provider: 'serper', key: 'k' }, { fetchImpl: async () => new Response('{"message":"Bad request"}', { status: 400 }) })
    await assert.rejects(bad.search('salom dunyo'), (e) => e instanceof SearchError && e.code === 'SEARCH_FAILED')
  })

  test('both keys: an empty Serper account moves the search to Brave, and only both dry fail', async () => {
    const { createSearch, SearchError } = await import('../src/modules/originality/search.js')
    let t = 1_000
    const calls = []
    let braveDry = false
    const fetchImpl = async (u) => {
      const host = new URL(String(u)).hostname
      calls.push(host)
      if (host.includes('serper')) return new Response(JSON.stringify({ message: 'Not enough credits', statusCode: 400 }), { status: 400 })
      if (braveDry) return new Response('{}', { status: 402 })
      return Response.json({ web: { results: [{ url: 'https://example.uz/a', title: 'A', description: 'salom' }] } })
    }
    const s = createSearch({ provider: 'serper', key: 'k', fallback: { provider: 'brave', key: 'b' } }, { fetchImpl, now: () => t })
    assert.equal(s.name, 'serper')
    assert.equal((await s.search('salom dunyo'))[0].url, 'https://example.uz/a')
    assert.equal(s.name, 'brave')
    calls.length = 0
    await s.search('ikkinçi')
    assert.deepEqual(calls, ['api.search.brave.com']) // the dry account is skipped while paused
    t += 11 * 60_000
    calls.length = 0
    await s.search('uçinçi')
    assert.deepEqual(calls, ['google.serper.dev', 'api.search.brave.com']) // tried again after the pause
    braveDry = true
    await assert.rejects(s.search('törtinçi'), (e) => e instanceof SearchError && e.code === 'SEARCH_QUOTA')
  })

  test('not enough coins: nothing is left behind', async () => {
    fakes()
    const { c, user } = await member()
    // enough for two ~15-coin checks, not three
    await srv.app.ctx.coins.credit(user.id, 40 - user.coins, { item: 'test', ref: `top-${user.id}` })
    const big = Array.from({ length: 60 }, () => OWN).join(' ') // ~1000 words → 15 coins
    for (let i = 0; i < 2; i++) await finished(c, (await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: big } })).body.report.id)
    const left = await balance(c)
    assert.ok(left < 15, String(left))
    const r = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: big } })
    assert.equal(r.status, 402)
    assert.equal((await c.req('GET', '/api/v1/originality/reports')).body.reports.length, 2)
  })

  test('AI estimate: free runs a day, then coins; explanation and disclaimer data', async () => {
    fakes()
    const { c } = await member()
    const text = `${OWN} ${COPIED} ${OWN}\n\n${COPIED} ${OWN}`
    const before = await balance(c)
    for (let i = 0; i < 3; i++) {
      const r = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'ai', text } })
      assert.equal(r.status, 202, JSON.stringify(r.body))
      assert.equal(r.body.report.free, true)
      const rep = await finished(c, r.body.report.id)
      assert.equal(rep.status, 'done')
      assert.equal(rep.result.confidence, 'low')
      assert.equal(rep.result.ai + rep.result.human, 100)
    }
    assert.equal(await balance(c), before)
    const paid = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'ai', text } })
    assert.equal(paid.body.report.free, false)
    assert.equal(await balance(c), before - paid.body.report.cost)
  })

  test('Humanizer keeps paragraphs and reports a lost citation', async () => {
    fakes()
    const { c } = await member()
    const text = 'Bu natija [3] da keltirilgan.\n\nIkkinçi paragraf matni.'
    const r = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'humanize', text, options: { style: 'academic', lang: 'uz' } } })
    assert.equal(r.status, 202, JSON.stringify(r.body))
    const rep = await finished(c, r.body.report.id)
    assert.equal(rep.status, 'done')
    assert.ok(rep.result.lost.includes('[3]'))
    assert.equal(rep.result.text.split('\n\n').length, 2)
  })

  test('PDF is premium; delete wipes the text', async () => {
    fakes()
    const { c, user } = await member()
    const start = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: TEXT, title: 'Hujjat' } })
    const rep = await finished(c, start.body.report.id)
    const no = await c.req('GET', `/api/v1/originality/reports/${rep.id}/pdf`)
    assert.equal(no.status, 403)
    assert.equal(no.body.error.code, 'PREMIUM_REQUIRED')
    await srv.app.ctx.coins.credit(user.id, 100, { item: 'test', ref: `test:${user.id}` })
    const pdf = await c.req('GET', `/api/v1/originality/reports/${rep.id}/pdf`)
    assert.equal(pdf.status, 200)
    assert.equal(pdf.body.subarray(0, 5).toString(), '%PDF-')

    assert.equal((await c.req('DELETE', `/api/v1/originality/reports/${rep.id}`)).status, 200)
    assert.equal((await c.req('GET', `/api/v1/originality/reports/${rep.id}`)).status, 404)
    const [row] = await srv.app.ctx.db.select().from((await import('../src/db/index.js')).schema.originalityReports).where((await import('drizzle-orm')).eq((await import('../src/db/index.js')).schema.originalityReports.id, rep.id))
    assert.equal(row.input, null)
    assert.equal(row.result, null)
    assert.ok(row.words > 0, 'numbers stay for statistics')
  })

  test('tool off and integration missing are clear errors', async () => {
    fakes()
    const { c } = await member()
    await svc().settings.save({ ...(await svc().settings.get()), humanize: { ...(await svc().settings.get()).humanize, enabled: false } })
    const off = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'humanize', text: 'Salom dunyo, bu matn.' } })
    assert.equal(off.body.error.code, 'TOOL_OFF')
    await svc().settings.save({ ...(await svc().settings.get()), humanize: { ...(await svc().settings.get()).humanize, enabled: true } })
    svc().deps.search = null
    const r = await c.req('POST', '/api/v1/originality/reports', { json: { kind: 'plagiarism', text: TEXT } })
    assert.equal(r.status, 503)
    assert.equal(r.body.error.code, 'SEARCH_OFF')
  })
})
