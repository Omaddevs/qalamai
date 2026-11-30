// «Plagiatsiz»: how much of a deck's text is the AI's own wording rather than copied from the files
// it was made from. Word 6-grams (shingles) of the slides are looked up among the documents' 6-grams;
// a phrase found there counts as copied. Names, numbers and terms alone never make 6 words in a row.
const N = 6

/** Lower-case words, letters and digits only (any script). */
const words = (text) => String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Every N-word phrase of a text, joined with spaces. */
function shingles(text, into = new Set()) {
  const w = words(text)
  for (let i = 0; i + N <= w.length; i++) into.add(w.slice(i, i + N).join(' '))
  return into
}

/** The phrases of the source documents (kept while the deck is written, then dropped). */
export const sourcePhrases = (texts) => texts.reduce((set, x) => shingles(x, set), new Set())

/** Every text on a slide (titles, bullets, cards …), image search phrases and ids left out. */
function slideText(v, out = []) {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) v.forEach((x) => slideText(x, out))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['type', 'image', 'imageCredit', 'icon', 'kind', 'elements', 'hi'].includes(k)) slideText(x, out)
  return out
}

/**
 * The share of the deck's phrases that are its own: { pct (0–100), copied, total }, or null when
 * the deck has too little text to tell.
 */
export function originality(slides, phrases) {
  let total = 0
  let copied = 0
  for (const s of slides) {
    for (const text of slideText(s)) {
      const own = shingles(text)
      total += own.size
      for (const p of own) if (phrases.has(p)) copied++
    }
  }
  if (total < 10) return null
  return { pct: Math.round(((total - copied) / total) * 100), copied, total }
}
