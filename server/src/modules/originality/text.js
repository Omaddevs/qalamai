// Text pieces for the Originality suite (pure functions, no I/O): sentences, word n-grams,
// the comparison with found sources, the writing statistics the AI detector shows, and the check
// that a rewrite kept every citation, number and link.

/** Words of a text in a form that compares across spellings: lower case, the new Uzbek letters
 * folded to the old ones (ö→o, ş→sh …) and apostrophes dropped, so «özbek», «oʻzbek» and «o'zbek» meet. */
const FOLD = { ö: 'o', ğ: 'g', ş: 'sh', ç: 'ch', ñ: 'ng' }
export function normWords(text) {
  return (
    String(text ?? '')
      .toLowerCase()
      .replace(/[ʻʼ'’`‘ʹ]/g, '')
      .replace(/[öğşçñ]/g, (c) => FOLD[c])
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}

/** Words as a person counts them (for totals and prices). */
export const countWords = (text) => (String(text ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'ʻʼ’‘-]*/gu) ?? []).length

export const SHINGLE = 5

/** Every N-word phrase of a word list, joined with spaces. */
export function shingles(words, n = SHINGLE, into = new Set()) {
  for (let i = 0; i + n <= words.length; i++) into.add(words.slice(i, i + n).join(' '))
  return into
}

const BIBLIO = /^\s*(foydalanilgan\s+adabiyotlar|foydalanilgan\s+manbalar|adabiyotlar\s+r[oö]ʻ?'?yxati|adabiyotlar|references|bibliography|works\s+cited|список\s+(использованной\s+)?литературы|литература|библиография|использованные\s+источники)\b/i

/**
 * The text cut into paragraphs and sentences.
 * → [{ t: sentence text, p: paragraph number, w: words, biblio?: true (after a references heading), quoted?: true }]
 */
export function splitSentences(text) {
  const out = []
  let inBiblio = false
  const paragraphs = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n|\n(?=\s*(?:[-•*–]|\d+[.)])\s)/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  paragraphs.forEach((para, p) => {
    if (BIBLIO.test(para) && para.length < 80) inBiblio = true
    const parts = para.split(/(?<=[.!?…])\s+(?=["«“(\[]?[\p{Lu}\p{N}])/u)
    for (const raw of parts) {
      const t = raw.trim()
      if (!t) continue
      const s = { t, p, w: countWords(t) }
      if (inBiblio) s.biblio = true
      // a sentence that is all a quotation (cited on purpose)
      if (/^["«“„].{20,}["»”“]\s*[.,;]?\s*(\(.{0,80}\))?\.?$/u.test(t)) s.quoted = true
      out.push(s)
    }
  })
  return out
}

/** Sentences worth a web search (long enough to be distinctive), at most `max`, spread over the text. */
export function pickQueries(sentences, max) {
  const usable = sentences.map((s, i) => ({ s, i })).filter(({ s }) => !s.biblio && !s.quoted && s.w >= 8)
  if (!usable.length || max <= 0) return []
  const want = Math.min(max, usable.length)
  const step = usable.length / want
  const picked = []
  for (let k = 0; k < want; k++) picked.push(usable[Math.floor(k * step)])
  return picked.map(({ s, i }) => ({ i, q: queryOf(s.t) }))
}

/** A search phrase from a sentence: up to 14 of its words from the middle, as written. */
export function queryOf(sentence) {
  const words = sentence.replace(/[«»"“”„()[\]]/g, ' ').split(/\s+/).filter(Boolean)
  if (words.length <= 14) return words.join(' ')
  const from = Math.floor((words.length - 14) / 2)
  return words.slice(from, from + 14).join(' ')
}

/** Readable text of an HTML page (scripts, styles, menus and footers left out). */
export function htmlText(html) {
  return String(html ?? '')
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) < 0x110000 ? Number(n) : 32))
    .replace(/[ \t]+/g, ' ')
}

export const MATCH = 0.5 // this share of a sentence's phrases found in one source: copied
export const PARTIAL = 0.2 // this share: similar (partly rewritten)

/**
 * Compares every sentence with the sources found.
 * @param sentences from splitSentences
 * @param sources [{ url, title, phrases: Set (5-grams of the page or of its search snippets), via: 'page'|'snippet' }]
 * @returns {{ sentences, sources, similarity, matchedWords, totalWords, checkedWords, excludedWords }}
 *   sentences get { m: 'match'|'partial', s: source index, r: share 0–1 } when found;
 *   similarity is the share of the counted words found in a source (copied words in full, partly
 *   rewritten sentences by the share of their phrases found).
 */
export function compare(sentences, sources) {
  const perSource = sources.map(() => 0)
  let total = 0
  let matched = 0
  let excluded = 0
  const out = sentences.map((s) => {
    total += s.w
    if (s.biblio || s.quoted) {
      excluded += s.w
      return { ...s }
    }
    const own = [...shingles(normWords(s.t))]
    if (!own.length) return { ...s }
    let best = -1
    let bestShare = 0
    sources.forEach((src, k) => {
      let hit = 0
      for (const ph of own) if (src.phrases.has(ph)) hit++
      const share = hit / own.length
      // a page's own text beats a snippet of the same share
      if (share > bestShare || (share === bestShare && share > 0 && best >= 0 && sources[best].via === 'snippet' && src.via === 'page')) {
        best = k
        bestShare = share
      }
    })
    if (best < 0 || bestShare < PARTIAL) return { ...s }
    const words = bestShare >= MATCH ? s.w : Math.round(s.w * bestShare)
    matched += words
    perSource[best] += words
    return { ...s, m: bestShare >= MATCH ? 'match' : 'partial', s: best, r: Math.round(bestShare * 100) / 100 }
  })
  const counted = Math.max(1, total - excluded)
  const used = sources
    .map((src, k) => ({ url: src.url, title: src.title, via: src.via, words: perSource[k], k }))
    .filter((x) => x.words > 0)
    .sort((a, b) => b.words - a.words)
  // renumber: sentences point into the list of sources that matched, biggest first
  const index = new Map(used.map((x, n) => [x.k, n]))
  for (const s of out) if (s.s != null) s.s = index.get(s.s)
  return {
    sentences: out,
    sources: used.map(({ k, ...x }) => ({ ...x, pct: Math.round((x.words / counted) * 1000) / 10 })),
    similarity: Math.round((matched / counted) * 1000) / 10,
    matchedWords: matched,
    totalWords: total,
    checkedWords: total - excluded,
    excludedWords: excluded,
  }
}

/* ───────── writing statistics (shown beside the AI detector's estimate) ───────── */

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

/**
 * Plain measures of how a text is written. They are explained to the user as signals, not proof:
 *   burstiness — how much sentence lengths vary (people vary more; 0 = all the same length);
 *   lexical — share of different words (type–token ratio over the first 400 words);
 *   repeats — share of 3-word phrases that occur more than once.
 */
export function writingStats(text) {
  const sentences = splitSentences(text).filter((s) => !s.biblio)
  const lens = sentences.map((s) => s.w).filter((n) => n > 0)
  const m = mean(lens)
  const sd = Math.sqrt(mean(lens.map((x) => (x - m) ** 2)))
  const words = normWords(text)
  const head = words.slice(0, 400)
  const tri = new Map()
  for (let i = 0; i + 3 <= words.length; i++) {
    const k = words.slice(i, i + 3).join(' ')
    tri.set(k, (tri.get(k) ?? 0) + 1)
  }
  const triTotal = Math.max(1, words.length - 2)
  let repeated = 0
  for (const n of tri.values()) if (n > 1) repeated += n
  return {
    sentences: lens.length,
    avgSentence: Math.round(m * 10) / 10,
    burstiness: m ? Math.round((sd / m) * 100) / 100 : 0,
    lexical: head.length ? Math.round((new Set(head).size / head.length) * 100) / 100 : 0,
    repeats: Math.round((repeated / triTotal) * 100) / 100,
  }
}

/** Paragraphs for the AI detector: blank-line blocks, very short ones joined to the next. */
export function paragraphsOf(text, { min = 25, max = 40 } = {}) {
  const raw = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n|\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const out = []
  let carry = ''
  for (const p of raw) {
    const joined = carry ? `${carry} ${p}` : p
    if (countWords(joined) < min) carry = joined
    else {
      out.push(joined)
      carry = ''
    }
  }
  if (carry) out.length ? (out[out.length - 1] += ` ${carry}`) : out.push(carry)
  return out.slice(0, max)
}

/* ───────── what a rewrite must keep ───────── */

/**
 * Things a rewrite may not lose: citations ([1], (Karimov, 2019)), links, e-mails, numbers with
 * their units and quoted passages. → array of exact strings.
 */
export function keepers(text) {
  const s = String(text ?? '')
  const found = new Set()
  const add = (re) => {
    for (const m of s.matchAll(re)) found.add(m[0].trim())
  }
  add(/\[\d+(?:\s*[,–-]\s*\d+)*(?:,\s*[^\]]{0,20})?\]/g) // [1] [2, 5] [3–7] [4, b. 12]
  add(/\((?:[\p{Lu}][\p{L}'ʻʼ’-]+(?:\s+(?:va|and|и|et al\.?|&)\s+[\p{Lu}][\p{L}'ʻʼ’-]+)?(?:\s+et al\.?)?,?\s+(?:19|20)\d{2}[a-z]?(?:[,;]\s*(?:b|p|s|с|стр)\.\s*\d+(?:[–-]\d+)?)?)\)/gu)
  add(/https?:\/\/[^\s)<>»"]+/g)
  add(/[\w.+-]+@[\w-]+\.[\w.-]+/g)
  add(/\b(?:19|20)\d{2}\b/g) // years
  add(/\d+(?:[.,]\d+)?\s?%/g)
  add(/\b\d{1,3}(?:[  ]\d{3})+(?:[.,]\d+)?\b|\b\d+[.,]\d+\b/g) // 12 500 · 3,14
  add(/«[^»]{3,200}»|"[^"]{3,200}"|“[^”]{3,200}”/g)
  return [...found]
}

/** The keepers of `before` that `after` lost (compared loosely: spaces and quote styles ignored). */
export function lostKeepers(before, after) {
  const flat = (x) => x.replace(/[\s ]+/g, '').replace(/[«»“”"„]/g, '"').toLowerCase()
  const hay = flat(after)
  return keepers(before).filter((k) => !hay.includes(flat(k)))
}
