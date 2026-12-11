// «Qöl yozuvi → Word»: photos of handwritten notebook pages → a typed, well-structured document.
// The model reads every page in one call and answers one block per line (JSON Lines), so the text
// shows up in the browser while it is still being read. The browser turns the blocks into the
// document editor's HTML and a Word file (src/handwriting/). The photos are not stored anywhere.

export const HW_MAX_PAGES = 10
export const HW_MODES = ['exact', 'pro']
/** One photo as base64: the browser sends ≤ 2400 px JPEGs (~0.5–1.2 MB), this leaves room. */
export const HW_IMAGE_MAX = 4_000_000
export const HW_MEDIA = ['image/jpeg', 'image/png', 'image/webp']

const BLOCKS = new Set(['h1', 'h2', 'h3', 'p', 'ul', 'ol', 'table', 'quote', 'math', 'page'])
const ALIGNS = new Set(['center', 'right'])

export const HW_SYSTEM = `You are an expert transcriber of handwriting. You turn photos of handwritten notebook pages (school and university notes, lectures, drafts, letters) into a clean typed document. Accuracy is everything: the reader will hand in this document instead of the notebook.

How to read:
- Read every page completely, top to bottom, in the order the photos are given. Do not skip, summarise or shorten anything; do not add content that is not written.
- Keep the language and the script exactly as written (Uzbek Latin — including the new letters Ö Ğ Ş Ç if the writer uses them, or oʻ gʻ sh ch —, Uzbek Cyrillic, Russian, English, Kazakh …). Never translate, never change the alphabet.
- Work out hard words from context: the subject of the notes, grammar, and the writer's own letter shapes elsewhere on the page. Numbers, names, dates, formulas and units must be copied exactly.
- Ignore what is not the writer's text: the notebook's printed grid or lines, margins, page numbers printed by the notebook, shadows, fingers, the table under the notebook.
- Crossed-out words are left out; words added above a line or with an arrow go where the writer put them.
- A word you still cannot read with confidence after all this: write your best reading wrapped in ⟦ ⟧, e.g. ⟦tahlil⟧. Use this only when you are truly unsure; never write "[unreadable]".

How to lay it out — the structure the writer meant, in the way a professional document would show it:
- Titles, topics ("Mavzu: …", underlined or centred lines, "1-ma'ruza") → headings (h1 for the main title, h2 for sections, h3 for sub-sections).
- Ordinary text → paragraphs. Join the lines of one paragraph (the notebook's line breaks are not paragraph breaks); start a new paragraph where the writer did.
- Dashes, dots or numbers at the start of lines → bullet ("ul") or numbered ("ol") lists, one item per point.
- Anything drawn as a grid of rows and columns → "table" (the first row is the header when it looks like one).
- A formula or equation standing on its own line → "math". Inside any text write powers as x^{2}, indices as a_{1}, and keep symbols as they are (√ π ≈ ≤ ≥ ∞ ° · × ÷ → ∫ Σ Δ α β).
- A definition, rule or quotation the writer boxed or set apart → "quote".
- Inline: **bold** for words the writer underlined or highlighted as key terms, *italic* only where it is clearly meant. Nothing else.
- A drawing, diagram or sketch cannot be typed: write one short paragraph in its place: [Figure: what it shows], with the word Figure and the description in the language of the notes.

Output format — one JSON object per line, nothing else (no prose, no code fences):
{"t":"h1","x":"…"}   {"t":"h2","x":"…"}   {"t":"h3","x":"…"}
{"t":"p","x":"…"}    with "a":"center" or "a":"right" only when the writer clearly centred or right-aligned that line (a signature, a date)
{"t":"ul","x":["…","…"]}   {"t":"ol","x":["…","…"],"start":1}
{"t":"table","x":[["header 1","header 2"],["cell","cell"]]}
{"t":"quote","x":"…"}
{"t":"math","x":"…"}
{"t":"page","n":2}   at the start of the second, third … photo (not before the first)
Last line: {"t":"end","title":"a short title for the file, from the notes","lang":"the language of the notes as a code: uz, uz-cyrl, ru, en, kk, ky, tg …"}`

const MODE_RULES = {
  exact: `Mode: exact copy. Type the words exactly as the writer wrote them, including their own spelling and punctuation — fix nothing.`,
  pro: `Mode: professional. Type every word the writer wrote, in their order and with their meaning, but fix what a careful editor would fix: obvious spelling slips, missing or wrong punctuation and capital letters, accidentally repeated words, shorthand that is clearly a slip of the pen. Keep the writer's wording and terms; do not rephrase sentences, do not add or remove ideas, do not "improve" the style. Common abbreviations the writer used on purpose (va h.k., t.b., m-n) stay.`,
}

/** The user message: the photos in order, then the task. */
export function hwContent({ images, mode, note = '' }) {
  const n = images.length
  return [
    ...images.flatMap((img, i) => [
      { type: 'text', text: `Page ${i + 1} of ${n}:` },
      { type: 'image', source: { type: 'base64', media_type: img.media, data: img.data } },
    ]),
    {
      type: 'text',
      text: [
        `Transcribe ${n === 1 ? 'this handwritten page' : `these ${n} handwritten pages`} into the document blocks.`,
        MODE_RULES[mode] ?? MODE_RULES.pro,
        note ? `The writer's note about these pages (use it to read names and terms right): ${note}` : '',
        'Answer with the JSON lines only.',
      ].filter(Boolean).join('\n\n'),
    },
  ]
}

const str = (v, max = 4000) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** One block from the model, checked and trimmed; null when it is not one. */
export function cleanBlock(json) {
  if (!json || typeof json !== 'object') return null
  const t = json.t
  if (t === 'end') return { t: 'end', title: str(json.title, 120), lang: str(json.lang, 12) }
  if (!BLOCKS.has(t)) return null
  if (t === 'page') {
    const n = Number(json.n)
    return Number.isInteger(n) && n > 1 && n <= 50 ? { t, n } : null
  }
  if (t === 'ul' || t === 'ol') {
    const items = (Array.isArray(json.x) ? json.x : []).map((x) => str(x)).filter(Boolean).slice(0, 200)
    if (!items.length) return null
    const start = Number(json.start)
    return { t, x: items, ...(t === 'ol' && Number.isInteger(start) && start > 1 && start < 10_000 ? { start } : {}) }
  }
  if (t === 'table') {
    const rows = (Array.isArray(json.x) ? json.x : [])
      .filter(Array.isArray)
      .slice(0, 300)
      .map((r) => r.slice(0, 20).map((c) => str(String(c ?? ''), 600)))
      .filter((r) => r.some(Boolean))
    if (!rows.length) return null
    const width = Math.max(...rows.map((r) => r.length))
    return { t, x: rows.map((r) => [...r, ...Array(width - r.length).fill('')]) }
  }
  const x = str(json.x)
  if (!x) return null
  return { t, x, ...(t === 'p' && ALIGNS.has(json.a) ? { a: json.a } : {}) }
}

/** How many words were marked as unsure (⟦…⟧) in a block. */
export function unsureCount(block) {
  const text = JSON.stringify(block.x ?? '')
  return (text.match(/⟦[^⟧]*⟧/g) ?? []).length
}
