// The web side of the plagiarism check: a search API finds pages that may hold a sentence, and
// the pages are read to compare their text. Keys stay on the server (env), never in the browser.
//
//   SERPER_API_KEY        serper.dev — Google results (recommended: best coverage of Uzbek sites)
//   BRAVE_SEARCH_API_KEY  api.search.brave.com — Brave's own index
//   ORIGINALITY_SEARCH    which one to use when both keys are set (serper | brave)
//
// Pages are fetched with the same guard as pasted image links (photos/fetchImage.js): only public
// addresses, checked when the connection is made, redirects followed by hand, size and time capped.
import http from 'node:http'
import https from 'node:https'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { safeLookup } from '../photos/fetchImage.js'
import { htmlText } from './text.js'

const PAGE_MAX = 3 * 1024 * 1024
const PAGE_TIMEOUT_MS = 12_000
const MAX_HOPS = 3
const SEARCH_TIMEOUT_MS = 15_000

export class SearchError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/** Hosts never counted as a source (our own pages; the user's text is not "copied" from QalamAI). */
const SKIP_HOSTS = /(^|\.)qalamai\.uz$/i

/* ───────── search providers ───────── */

/** How long a provider whose account is empty (or key refused) is skipped when a fallback exists. */
const PROVIDER_PAUSE_MS = 10 * 60_000

/**
 * Provider from config: { name, search(q, { lang, signal }) → [{ url, title, snippet }] } or null.
 * With cfg.fallback (the other key), an empty account or refused key on the main provider moves the
 * search to the fallback, and the main one is skipped for a while; only when both fail does the
 * caller see SEARCH_QUOTA / SEARCH_KEY. `name` is the provider answering now.
 */
export function createSearch(cfg, { fetchImpl = fetch, log = null, now = Date.now } = {}) {
  if (!cfg) return null
  const main = createOne(cfg, fetchImpl)
  if (!cfg.fallback) return main
  const spare = createOne(cfg.fallback, fetchImpl)
  let mainPausedUntil = 0
  const deadAccount = (err) => err instanceof SearchError && (err.code === 'SEARCH_QUOTA' || err.code === 'SEARCH_KEY')
  return {
    get name() {
      return now() < mainPausedUntil ? spare.name : main.name
    },
    async search(q, opts = {}) {
      if (now() >= mainPausedUntil) {
        try {
          return await main.search(q, opts)
        } catch (err) {
          if (!deadAccount(err)) throw err
          if (mainPausedUntil === 0 || now() >= mainPausedUntil) log?.warn?.({ code: err.code, from: main.name, to: spare.name }, 'originality search: switching to fallback')
          mainPausedUntil = now() + PROVIDER_PAUSE_MS
        }
      }
      return spare.search(q, opts)
    },
  }
}

function createOne(cfg, fetchImpl) {
  const timeout = (signal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(SEARCH_TIMEOUT_MS)]) : AbortSignal.timeout(SEARCH_TIMEOUT_MS))
  const fail = async (res) => {
    if (res.status === 401 || res.status === 403) throw new SearchError('SEARCH_KEY', 'Qidiruv API kaliti notöğri')
    if (res.status === 402 || res.status === 429) throw new SearchError('SEARCH_QUOTA', 'Qidiruv API limiti tugagan')
    // Serper answers an empty account with 400 {"message":"Not enough credits"}, not 402
    const text = await res.text().catch(() => '')
    if (/credit|balance|quota/i.test(text)) throw new SearchError('SEARCH_QUOTA', 'Qidiruv API limiti tugagan')
    throw new SearchError('SEARCH_FAILED', `Qidiruv API xatosi (${res.status})`)
  }
  const clean = (items) =>
    items
      .filter((x) => x.url && /^https?:\/\//.test(x.url))
      .filter((x) => {
        try {
          return !SKIP_HOSTS.test(new URL(x.url).hostname)
        } catch {
          return false
        }
      })
      .map((x) => ({ url: x.url, title: String(x.title ?? '').slice(0, 300), snippet: String(x.snippet ?? '').replace(/<[^>]+>/g, '') }))

  if (cfg.provider === 'brave') {
    return {
      name: 'brave',
      async search(q, { lang, signal } = {}) {
        const u = new URL(cfg.url ?? 'https://api.search.brave.com/res/v1/web/search')
        u.searchParams.set('q', q)
        u.searchParams.set('count', '10')
        if (lang === 'ru' || lang === 'en') u.searchParams.set('search_lang', lang)
        const res = await fetchImpl(u, { headers: { accept: 'application/json', 'x-subscription-token': cfg.key }, signal: timeout(signal) })
        if (!res.ok) await fail(res)
        const body = await res.json()
        return clean((body?.web?.results ?? []).map((r) => ({ url: r.url, title: r.title, snippet: [r.description, ...(r.extra_snippets ?? [])].join(' ') })))
      },
    }
  }
  return {
    name: 'serper',
    async search(q, { lang, signal } = {}) {
      const body = { q, num: 10, ...(lang === 'uz' ? { gl: 'uz' } : lang === 'ru' ? { gl: 'ru', hl: 'ru' } : {}) }
      const res = await fetchImpl(cfg.url ?? 'https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': cfg.key },
        body: JSON.stringify(body),
        signal: timeout(signal),
      })
      if (!res.ok) await fail(res)
      const json = await res.json()
      return clean((json?.organic ?? []).map((r) => ({ url: r.link, title: r.title, snippet: r.snippet })))
    },
    /** Searches left on the account (asking is free); null when it can't be told. */
    async credit() {
      const res = await fetchImpl('https://google.serper.dev/account', { headers: { 'x-api-key': cfg.key }, signal: AbortSignal.timeout(4_000) })
      const left = res.ok ? (await res.json())?.balance : null
      return typeof left === 'number' ? left : null
    },
  }
}

/* ───────── reading a found page ───────── */

function decode(buf, type) {
  const head = buf.subarray(0, 2048).toString('latin1')
  const cs = (/charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8').toLowerCase()
  try {
    return new TextDecoder(cs).decode(buf)
  } catch {
    return buf.toString('utf8')
  }
}

function getOnce(url, signal) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http
    const req = lib.get(
      url,
      {
        lookup: safeLookup,
        signal,
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; QalamAI-Originality/1.0; +https://qalamai.uz)',
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
          'accept-encoding': 'gzip, deflate, br',
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          return resolve({ redirect: res.headers.location })
        }
        const type = String(res.headers['content-type'] ?? '').toLowerCase()
        if (res.statusCode !== 200 || !/text\/html|application\/xhtml|text\/plain/.test(type)) {
          res.resume()
          return reject(new Error(`status ${res.statusCode} ${type}`))
        }
        const enc = String(res.headers['content-encoding'] ?? '')
        const stream = enc.includes('br') ? res.pipe(createBrotliDecompress()) : enc.includes('gzip') ? res.pipe(createGunzip()) : enc.includes('deflate') ? res.pipe(createInflate()) : res
        const chunks = []
        let size = 0
        stream.on('data', (c) => {
          size += c.length
          if (size > PAGE_MAX) {
            res.destroy()
            resolve({ type, body: Buffer.concat(chunks) }) // the start of a huge page is enough
          } else chunks.push(c)
        })
        stream.on('end', () => resolve({ type, body: Buffer.concat(chunks) }))
        stream.on('error', reject)
      },
    )
    req.on('error', reject)
  })
}

/** The readable text of a public web page, or null when it cannot be read. */
export async function fetchPageText(address, { signal } = {}) {
  let url
  try {
    url = new URL(address)
  } catch {
    return null
  }
  const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(PAGE_TIMEOUT_MS)]) : AbortSignal.timeout(PAGE_TIMEOUT_MS)
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port))) return null
    let res
    try {
      res = await getOnce(url, sig)
    } catch {
      return null
    }
    if (res.redirect) {
      try {
        url = new URL(res.redirect, url)
      } catch {
        return null
      }
      continue
    }
    const text = decode(res.body, res.type)
    return res.type.includes('text/plain') ? text : htmlText(text)
  }
  return null
}
