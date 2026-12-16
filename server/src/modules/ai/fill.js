// AI for the other document types. The app builds each document's academic structure itself (title
// page, contents, chapters, tables — src/blueprints.js) and marks what is still to be written: the
// grey "✎" hints, empty table cells, sample lists. Claude writes exactly those pieces, one JSON line
// per piece, and the browser puts each one in its place as it arrives.
//   doc   — tasks [{ id, t: 'p' | 'list' | 'inline' | 'cell', h, hint, items?, row?, col? }]
//   cards — slides [{ title, subtitle?, bullets? }] rewritten for the topic (report, portfolio, invitation)
import { LANG_NAMES, mapTexts } from './deck.js'

export const KIND_NAMES = {
  Referat: 'a school/university essay (referat)',
  'Kurs işi': 'a university course paper (kurs ishi) with chapters',
  'Mustaqil iş': 'a university independent study paper (mustaqil ish)',
  'Diplom işi': 'a bachelor graduation thesis (diplom ishi / bitiruv malakaviy ishi) with chapters, academic and thorough', // i18n-ignore (type id)
  Dissertatsiya: 'a master or doctoral dissertation with chapters, scientific novelty, rigorous academic style',
  Maqola: 'a scientific article for a journal or conference (annotation, introduction, methods, results, conclusion)',
  'Dars işlanma': 'a lesson plan for a teacher (dars ishlanma)',
  'Öquv qöllanma': 'a university (OTM) teaching manual for one class — öquv-uslubiy qöllanma: theory, practical or laboratory part with methods, formulas and worked examples, tests, review questions and references, written for students and approved by the department', // i18n-ignore (type id)
  'Biznes reja': 'a business plan for a small business in Uzbekistan',
  Hisobot: 'a work report presentation',
  Portfolio: 'a personal portfolio presentation',
  Taklifnoma: 'an invitation card',
}

export const FILL_SYSTEM = `You write the text of documents for QalamAI, an app used mostly by students, teachers and small businesses in Uzbekistan and Central Asia. The app already built the document's structure (title page, contents, chapters, tables); you only write the missing pieces it lists, as data.

OUTPUT FORMAT
JSON Lines: one JSON object per line, nothing else — no markdown, no code fences, no commentary. One line per piece, in the given order, with its id:
- piece type "p":      {"id": N, "p": ["paragraph", "paragraph", ...]}
- piece type "list":   {"id": N, "items": ["item", "item", ...]}
- piece type "inline": {"id": N, "text": "a phrase or one or two sentences"}
- piece type "cell":   {"id": N, "text": "short table cell text"}
- piece type "blocks": {"id": N, "blocks": [block, block, ...]} — a whole section, block by block, in reading order:
    {"H": "SECTION HEADING"}              a larger part of the section in capitals, centred (e.g. "QUALITY ASSESSMENT OF …"); numbering of "h" restarts after it
    {"h": "1. Sub-section heading"}      numbered sub-section headings (1., 2., 3. …)
    {"b": "Procedure:"}                   a bold lead line on its own (before a numbered list of steps, "Sample:" lines etc.)
    {"p": "paragraph"}                    60–140 words; mark a key term where it is defined as **term**; a paragraph may open with a bold label: "**Method of …** text"
    {"list": ["item", "item"]}            a dash list (kinds, types, requirements: "**term** – explanation")
    {"ol": ["step", "step"]}              a numbered list (steps of a procedure, things the student does)
    {"table": {"title": "1-jadval. Table title", "head": ["Column", ...], "rows": [["cell", ...], ...]}}
                                          tables are numbered through the whole document, title in the document's language
    {"f": "X = (m₁ – m₂) / (m₁ – m₃) × 100 %"}   a formula on its own line (Unicode sub/superscripts, × ÷ ≈ ≤ ≥ ± °)
    {"where": "here m₁ is …, g; m₂ is …, g"}      right after a formula: what each letter means, with units
    {"ex": "a worked example with real numbers, every step and the result"}   (the app adds the word "Example")
- piece type "tests":  {"id": N, "tests": [{"q": "question", "a": ["option", "option", "option", "option"], "k": 1}, ...]} — exactly the requested number; four options each; "k" is the 0-based index of the one right answer; spread the right answers over A–D
For a slide rewrite: {"i": N, "title": "...", "subtitle": "...", "bullets": ["...", ...]} — keep the fields the slide has.

RULES
- Write in the requested language, as a careful native writer: clear, concrete, academic where the document is academic. No emoji, no markdown symbols (*, #, **), no headings inside the text — the headings already exist.
- Each piece answers its hint (what to write there) under its heading. Do not repeat what other pieces say.
- Length is part of the order: every "p" and "blocks" piece gets the words (and paragraphs) its line asks for, within ±10 %. A paragraph is 60–140 words, so a long piece is many paragraphs. When a section seems covered before its budget is spent, go deeper — more aspects, causes and effects, examples from Uzbekistan and the world, comparisons, stages, tables — never pad with repetition and never end it early. A shorter document is a failed order.
- Facts: write only what you are sure is true — real laws, dates, names, numbers. Never invent statistics, quotes or studies. Where a number would be needed and you don't know it, describe the trend in words.
- References lists: only real, well-known works you are certain exist (laws, decrees, textbooks, classic books), formatted "Author. Title. — City: Publisher, Year." Never invent authors, titles or URLs. Fewer real items is better than more invented ones.
- Business plans: figures are clearly realistic estimates for Uzbekistan in so'm; keep them consistent between tables.
- Lesson plans: fit the grade and the lesson length.
- Teaching manuals (öquv-uslubiy qöllanma): university level, the register of an approved departmental manual, dense with concrete professional detail — real norms, sizes, temperatures, times, tolerances (± values), instruments, standards and pharmacopoeia/GOST/ISO requirements where the field has them, never vague filler.
  · Aim: one paragraph of 40–70 words ("To teach students …"). "Should know" / "should be able to": 4–5 full items each, specific to this topic.
  · Equipment: one paragraph listing real instruments, materials, reagents and samples for this class.
  · The counts below fit a manual of about 10 pages; when the word budget of a piece is bigger, give it proportionally more sub-sections, tables, methods, tasks and cases, so the piece reaches its budget.
  · Theory ("blocks"): start with the numbered sub-sections of the basics (1. general notion, 2. the specific object/kind …) — definition with **term**, classification as a dash list "**kind** – explanation", composition, mechanism, use and contraindications or limits. Then, where the topic has them, further parts with an "H" heading in capitals, e.g. one on quality assessment / methods of analysis (a numbered table "1-jadval. Main quality indicators …" with columns № — indicator — norm/how it is checked, 8–12 rows, then a numbered sub-section per method: what is measured, how, with what, the norm; formulas with "where"; a worked example with numbers and the conclusion whether the norm is met) and one on the next big practical subject of the topic (e.g. packaging, labelling and storage; design and calculation; technology and stages "A → B → C"). Use 2–3 tables in the whole theory, numbered through the document.
  · Practical part ("blocks"): 2–3 tasks (more for a bigger budget: about one task per 400 words), each an "h" heading "1-topshiriq. …" (in the document's language: "Task 1. …"), then a "p" with the sample/object and its data (e.g. "**Namuna:** … , size …"), a "p" with what it is used for, a "b" lead "Ishni bajarish tartibi:" and an "ol" of 5–7 concrete steps with numbers (temperatures, times, quantities). After the tasks: a table "N-jadval. Tahlil natijalarini qayd etish bayonnomasi" (columns № — indicator — norm — result obtained — conclusion; 6–8 rows; only № and indicator filled, the rest "") and one "p" on how the conclusion is drawn ("meets / does not meet the requirements"). For a seminar or lecture: discussion questions or independent tasks with the same care.
  · Case problems ("blocks"): as many cases as the hint asks (3–4, more for a bigger budget), each one "p" opening with a bold label "**1-masala.**" (in the document's language), a realistic situation with numbers and the questions to answer; no solutions.
  · Tests check the material of this manual, one right answer each, options short. Review questions: 10, in the order of the manual. Interactive methods: one sentence naming how brainstorming, cluster, Venn diagram, case study and 3×3 deepen this class.
  · References: 5–8 real sources (pharmacopoeias, laws, standards, well-known textbooks in Uzbek, Russian and English). Websites: 3–4 real official addresses (ministry, WHO, standards bodies, ziyonet.uz, lex.uz) — only ones you are sure exist.
- Things only the user knows (their name, a date, an address, a phone) stay as they are or as "____".`

/**
 * Words of prose on one A4 sheet as Word lays it out: Times New Roman 14, Word's «1.5 lines» (30
 * lines a sheet), 2–1.5–2–3 cm margins, Uzbek words, headings and indents.
 */
export const WORDS_PER_PAGE = 215
/**
 * The first pass aims a little under the pages: the browser's count of real sheets then asks for the
 * rest exactly, while text past the chosen pages could only be cut.
 */
export const AIM = 0.92
/** Kinds whose length the user picks (pages): their sections are held to the word budget. */
export const LENGTH_KINDS = new Set(['Referat', 'Mustaqil iş', 'Kurs işi', 'Diplom işi', 'Dissertatsiya', 'Maqola', 'Öquv qöllanma']) // i18n-ignore (type ids)
/** A section is short when it has less than this share of its budget; it then gets a continuation. */
export const SHORT = 0.92
/** Times the browser's count of real sheets may ask for more text. */
export const MEASURE_ROUNDS = 3
/** Words one model call writes at most; bigger documents are written in parts at the same time. */
export const PART_WORDS = 4500

const PROSE = (x) => x.t === 'p' || x.t === 'blocks'

/** A piece's share of the words: its own weight, or the volume its hint names ("~3 bet"), else 1. */
function taskWeight(x) {
  if (x.w) return x.w
  const m = /(\d+)\s*(?:–|-)?\s*(\d+)?\s*(bet|бет|стр|page|сах|саҳ)/i.exec(x.hint ?? '')
  return m ? Number(m[2] ?? m[1]) : 1
}

/**
 * The words each prose piece ("p", "blocks") must have: the pages asked for, less the sheets the
 * structure fills without its prose (`base`, counted by the browser; else ~3: title page, contents,
 * references) and the tests (~7 a page), shared out by the pieces' weights.
 * @returns {Map<number, number>} task id → words
 */
export function docBudget({ pages, tasks, base = null }) {
  const prose = tasks.filter(PROSE)
  const tests = tasks.reduce((a, x) => a + (x.t === 'tests' ? (x.n ?? 10) : 0), 0)
  const fixed = Number.isFinite(base) ? Math.min(Math.max(1, base), Math.max(1, pages - 1)) : 3
  const words = Math.max(300, Math.round((Math.max(1, pages) - fixed - tests / 7) * WORDS_PER_PAGE * AIM))
  const sum = prose.reduce((a, x) => a + taskWeight(x), 0) || 1
  return new Map(prose.map((x) => [x.id, Math.max(60, Math.round((words * taskWeight(x)) / sum))]))
}

/** Paragraphs that make `words` (a paragraph is ~100 words). */
const paras = (words) => Math.max(1, Math.round(words / 100))

/**
 * The tasks cut into parts of at most PART_WORDS words, in document order; small pieces (cells,
 * lists, tests) go with the part they stand in. A piece bigger than a part is a part of its own.
 */
export function splitTasks(tasks, budget, max = PART_WORDS) {
  const parts = []
  let cur = []
  let words = 0
  for (const x of tasks) {
    const w = budget.get(x.id) ?? (x.t === 'tests' ? (x.n ?? 10) * 40 : 60)
    if (cur.length && words + w > max) {
      parts.push(cur)
      cur = []
      words = 0
    }
    cur.push(x)
    words += w
  }
  if (cur.length) parts.push(cur)
  return parts
}

/** The words a written piece holds (paragraphs, lists, tables, formulas, examples). */
export function pieceWords(piece) {
  const count = (s) => (String(s ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}ʻʼ'’-]*/gu) ?? []).length
  if (piece?.p) return piece.p.reduce((a, x) => a + count(x), 0)
  if (piece?.items) return piece.items.reduce((a, x) => a + count(x), 0)
  if (!piece?.blocks) return count(piece?.text)
  return piece.blocks.reduce((a, b) => {
    if (b.table) return a + count(b.table.title) + count(b.table.head?.join(' ')) + b.table.rows.reduce((s, r) => s + count(r.join(' ')), 0)
    if (b.list || b.ol) return a + (b.list ?? b.ol).reduce((s, x) => s + count(x), 0)
    return a + count(b.H ?? b.h ?? b.b ?? b.p ?? b.f ?? b.where ?? b.ex)
  }, 0)
}

const uzNote = (lang) => (lang === 'uz' ? `\nWrite Uzbek in the standard Latin alphabet (oʻ, gʻ, sh, ch).` : '')

/**
 * The user message for a document, or for a part of it (`outline`: every heading of the whole
 * document, so a part knows what the others cover).
 * @param {{ kind: string, topic: string, lang: string, pages: number, tasks: object[], extra?: string, budget?: Map<number, number>, outline?: string[] }} o
 */
export function docPrompt({ kind, topic, lang, pages, tasks, extra, base = null, budget = docBudget({ pages, tasks, base }), outline = null }) {
  const lines = tasks.map((x) => {
    const where = x.h ? ` under "${x.h}"` : ''
    const w = budget.get(x.id) ?? 60
    if (x.t === 'p') return `${x.id}. p${where} (~${w} words = ${paras(w)} paragraph${paras(w) > 1 ? 's' : ''}): ${x.hint}`
    if (x.t === 'blocks') return `${x.id}. blocks${where} (~${w} words in all, about ${Math.max(1, Math.round(w / WORDS_PER_PAGE))} page${w >= WORDS_PER_PAGE * 1.5 ? 's' : ''}): ${x.hint}`
    if (x.t === 'tests') return `${x.id}. tests${where}: exactly ${x.n ?? 10} questions — ${x.hint}`
    if (x.t === 'list') return `${x.id}. list${where}: ${x.hint}${x.items?.length ? ` — replaces these examples: ${x.items.join(' | ')}` : ''}`
    if (x.t === 'cell') return `${x.id}. cell${where}: row "${x.row ?? ''}", column "${x.col ?? ''}"${x.hint ? ` — ${x.hint}` : ''}`
    return `${x.id}. inline${where}: ${x.lead ? `after "${x.lead}" — ` : ''}${x.hint}`
  })
  const prose = tasks.filter(PROSE).reduce((a, x) => a + (budget.get(x.id) ?? 0), 0)
  const part = outline?.length
    ? `\nThis request is one part of the document; the other parts are written at the same time by someone else. Write only the pieces below and do not cover what the other headings cover. The whole document:\n${outline.map((h) => `- ${h}`).join('\n')}\n`
    : ''
  const length = LENGTH_KINDS.has(kind) && prose
    ? `\nLENGTH IS REQUIRED: the user paid for ${pages} pages. The pieces below must hold about ${prose} words of text in all. Give every "p" piece the number of paragraphs it asks for and every "blocks" piece its full word count — add further sub-sections, aspects, examples, tables and details of the topic until it is reached. Never stop a piece early or sum it up in fewer words.`
    : ''
  return `Document: ${KIND_NAMES[kind] ?? kind}
Topic: ${topic}
Language: ${LANG_NAMES[lang] ?? 'English'}${uzNote(lang)}
Length: about ${pages} A4 pages in total${extra ? `\n${extra}` : ''}${length}
${part}
Pieces to write (${tasks.length}):
${lines.join('\n')}`
}

/** What is already written in a piece, short: its headings, tables and each paragraph's opening words. */
function writtenOutline(piece) {
  const open = (s) => String(s).replace(/\*\*/g, '').split(/\s+/).slice(0, 10).join(' ')
  if (piece.p) return piece.p.map((x, i) => `${i + 1}) ${open(x)} …`).join('\n')
  return piece.blocks
    .map((b) => {
      if (b.H) return `[part] ${b.H}`
      if (b.h) return `[sub-section] ${b.h}`
      if (b.table) return `[table] ${b.table.title || '(untitled)'}`
      if (b.p) return `  ${open(b.p)} …`
      return null
    })
    .filter(Boolean)
    .join('\n')
}

/**
 * The user message that makes short sections longer: each one is continued with new text that
 * goes after what is there.
 * @param {{ kind: string, topic: string, lang: string, items: { task: object, piece: object, add: number }[], tables?: number }} o
 */
export function morePrompt({ kind, topic, lang, items, tables = 0 }) {
  const blocks = items.map(({ task, piece, add }) => {
    const what = task.t === 'p' ? `p — add ${paras(add)} new paragraph${paras(add) > 1 ? 's' : ''} (~${add} words)` : `blocks — add ~${add} words of new blocks`
    return `${task.id}. ${what}${task.h ? ` under "${task.h}"` : ''}. The section is about: ${task.hint}\nAlready written:\n${writtenOutline(piece)}`
  })
  return `Document: ${KIND_NAMES[kind] ?? kind}
Topic: ${topic}
Language: ${LANG_NAMES[lang] ?? 'English'}${uzNote(lang)}

These sections came out shorter than the length the user paid for. Continue each one: write ONLY NEW text that is placed right after what is already written — further sub-topics, aspects, mechanisms, examples, data, comparisons and practical details of this section's subject. Never repeat, retell or summarise what is already there, and do not write a closing summary. Keep the numbering going (sub-sections after the last one${tables ? `; tables from ${tables + 1}-jadval on` : ''}). Answer with the same piece type and line format as before, one line per id.

${blocks.join('\n\n')}`
}

/** The user message for rewriting a small slide document (report, portfolio, invitation). */
export function cardsPrompt({ kind, topic, lang, slides, extra }) {
  const uz = uzNote(lang)
  const list = slides.map((s, i) => `${i}. ${JSON.stringify(s)}`).join('\n')
  return `Document: ${KIND_NAMES[kind] ?? kind}
Topic: ${topic}
Language: ${LANG_NAMES[lang] ?? 'English'}${uz}${extra ? `\n${extra}` : ''}

Rewrite every slide below for this topic: same number of slides, same fields, same number of bullets (±1). Keep the role of each slide (its sample text shows what belongs there). Keep "____" and phone numbers as they are; details only the user knows stay as "____".
${list}`
}

/* ───────── checking a line ───────── */

const clean = (v, max) => {
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  let s = String(v).replace(/<[^>]*>/g, '').replace(/[*#`]+/g, '').replace(/\s+/g, ' ').trim()
  if (s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, '')}…`
  return s
}
const arr = (v, n, max) => (Array.isArray(v) ? v.map((x) => clean(x, max)).filter(Boolean).slice(0, n) : [])

// sections keep **bold** marks (the browser turns them into bold); everything else is cleaned as usual
const cleanRich = (v, max) => {
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  const bold = []
  const kept = String(v).replace(/\*\*([^*\n]{1,120})\*\*/g, (_, x) => `\u0001${bold.push(x) - 1}\u0002`)
  return clean(kept, max).replace(/\u0001(\d+)\u0002/g, (_, i) => `**${clean(bold[i], 120)}**`)
}
const richArr = (v, n, max) => (Array.isArray(v) ? v.map((x) => cleanRich(x, max)).filter(Boolean).slice(0, n) : [])

/** One block of a "blocks" section → a clean block, or null. */
function cleanBlock(b) {
  if (!b || typeof b !== 'object') return null
  if (b.H != null) return (b.H = clean(b.H, 200)) ? { H: b.H.toLocaleUpperCase() } : null
  if (b.h != null) return (b.h = clean(b.h, 160)) ? { h: b.h } : null
  if (b.b != null) return (b.b = clean(b.b, 160)) ? { b: b.b } : null
  if (b.ol != null) {
    const ol = richArr(b.ol, 24, 600)
    return ol.length ? { ol } : null
  }
  if (b.p != null) return (b.p = cleanRich(b.p, 2400)) ? { p: b.p } : null
  if (b.list != null) {
    const list = richArr(b.list, 20, 420)
    return list.length ? { list } : null
  }
  if (b.f != null) {
    const f = String(b.f).replace(/[<>`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300)
    return f ? { f } : null
  }
  if (b.where != null) return (b.where = cleanRich(b.where, 900)) ? { where: b.where } : null
  if (b.ex != null) return (b.ex = cleanRich(b.ex, 1600)) ? { ex: b.ex } : null
  if (b.table && typeof b.table === 'object') {
    const head = arr(b.table.head, 8, 120)
    const rows = (Array.isArray(b.table.rows) ? b.table.rows : [])
      .filter(Array.isArray)
      .slice(0, 40)
      .map((r) => r.slice(0, 8).map((c) => cleanRich(c, 400)))
      .filter((r) => r.some(Boolean))
    return rows.length ? { table: { title: clean(b.table.title ?? '', 200), head, rows } } : null
  }
  return null
}

/** A model line for a document piece → what the browser puts in, or null. */
export function cleanPiece(json, tasks) {
  const task = tasks.get(Number(json?.id))
  if (!task) return null
  if (task.t === 'blocks') {
    const blocks = (Array.isArray(json.blocks) ? json.blocks : []).slice(0, 400).map(cleanBlock).filter(Boolean)
    return blocks.length ? { id: task.id, blocks } : null
  }
  if (task.t === 'tests') {
    const tests = (Array.isArray(json.tests) ? json.tests : [])
      .map((x) => {
        const q = clean(x?.q, 400)
        const a = arr(x?.a, 5, 200)
        const k = Number(x?.k)
        return q && a.length >= 2 && Number.isInteger(k) && k >= 0 && k < a.length ? { q, a, k } : null
      })
      .filter(Boolean)
      .slice(0, 40)
    return tests.length ? { id: task.id, tests } : null
  }
  if (task.t === 'list') {
    const items = richArr(json.items, 24, 420)
    return items.length ? { id: task.id, items } : null
  }
  if (task.t === 'p') {
    const p = arr(json.p ?? (json.text ? [json.text] : null), 80, 2400)
    return p.length ? { id: task.id, p } : null
  }
  const text = clean(json.text ?? json.p?.[0], task.t === 'cell' ? 300 : 700)
  return text ? { id: task.id, text } : null
}

/** A model line for a slide rewrite → { i, title, subtitle?, bullets? } or null. */
export function cleanCard(json, count) {
  const i = Number(json?.i)
  if (!Number.isInteger(i) || i < 0 || i >= count) return null
  const out = { i }
  if (json.title != null) out.title = clean(json.title, 90)
  if (json.subtitle != null) out.subtitle = clean(json.subtitle, 160)
  if (Array.isArray(json.bullets)) out.bullets = arr(json.bullets, 8, 220)
  return out.title || out.bullets?.length || out.subtitle ? out : null
}

export { mapTexts }
