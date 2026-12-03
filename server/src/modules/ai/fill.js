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
- Length: follow the word budget given for each "p" piece. A paragraph is 60–140 words.
- Facts: write only what you are sure is true — real laws, dates, names, numbers. Never invent statistics, quotes or studies. Where a number would be needed and you don't know it, describe the trend in words.
- References lists: only real, well-known works you are certain exist (laws, decrees, textbooks, classic books), formatted "Author. Title. — City: Publisher, Year." Never invent authors, titles or URLs. Fewer real items is better than more invented ones.
- Business plans: figures are clearly realistic estimates for Uzbekistan in so'm; keep them consistent between tables.
- Lesson plans: fit the grade and the lesson length.
- Teaching manuals (öquv-uslubiy qöllanma): university level, the register of an approved departmental manual, dense with concrete professional detail — real norms, sizes, temperatures, times, tolerances (± values), instruments, standards and pharmacopoeia/GOST/ISO requirements where the field has them, never vague filler.
  · Aim: one paragraph of 40–70 words ("To teach students …"). "Should know" / "should be able to": 4–5 full items each, specific to this topic.
  · Equipment: one paragraph listing real instruments, materials, reagents and samples for this class.
  · Theory ("blocks"): start with the numbered sub-sections of the basics (1. general notion, 2. the specific object/kind …) — definition with **term**, classification as a dash list "**kind** – explanation", composition, mechanism, use and contraindications or limits. Then, where the topic has them, further parts with an "H" heading in capitals, e.g. one on quality assessment / methods of analysis (a numbered table "1-jadval. Main quality indicators …" with columns № — indicator — norm/how it is checked, 8–12 rows, then a numbered sub-section per method: what is measured, how, with what, the norm; formulas with "where"; a worked example with numbers and the conclusion whether the norm is met) and one on the next big practical subject of the topic (e.g. packaging, labelling and storage; design and calculation; technology and stages "A → B → C"). Use 2–3 tables in the whole theory, numbered through the document.
  · Practical part ("blocks"): 2–3 tasks, each an "h" heading "1-topshiriq. …" (in the document's language: "Task 1. …"), then a "p" with the sample/object and its data (e.g. "**Namuna:** … , size …"), a "p" with what it is used for, a "b" lead "Ishni bajarish tartibi:" and an "ol" of 5–7 concrete steps with numbers (temperatures, times, quantities). After the tasks: a table "N-jadval. Tahlil natijalarini qayd etish bayonnomasi" (columns № — indicator — norm — result obtained — conclusion; 6–8 rows; only № and indicator filled, the rest "") and one "p" on how the conclusion is drawn ("meets / does not meet the requirements"). For a seminar or lecture: discussion questions or independent tasks with the same care.
  · Case problems ("blocks"): 4 cases, each one "p" opening with a bold label "**1-masala.**" (in the document's language), a realistic situation with numbers and the questions to answer; no solutions.
  · Tests check the material of this manual, one right answer each, options short. Review questions: 10, in the order of the manual. Interactive methods: one sentence naming how brainstorming, cluster, Venn diagram, case study and 3×3 deepen this class.
  · References: 5–8 real sources (pharmacopoeias, laws, standards, well-known textbooks in Uzbek, Russian and English). Websites: 3–4 real official addresses (ministry, WHO, standards bodies, ziyonet.uz, lex.uz) — only ones you are sure exist.
- Things only the user knows (their name, a date, an address, a phone) stay as they are or as "____".`

const per = (n) => Math.max(60, Math.round(n))

/**
 * The user message for a document.
 * @param {{ kind: string, topic: string, lang: string, pages: number, tasks: object[], extra?: string }} o
 */
export function docPrompt({ kind, topic, lang, pages, tasks, extra }) {
  // ~260 words a page; the title page, contents and references don't count
  const blocks = tasks.filter((x) => x.t === 'p' || x.t === 'blocks')
  const words = Math.max(300, (Math.max(1, pages) - 3) * 260)
  // hints that name a volume ("~3 bet") get more of the budget
  const weight = (x) => {
    if (x.w) return x.w
    const m = /(\d+)\s*(?:–|-)?\s*(\d+)?\s*(bet|бет|стр|page|сах|саҳ)/i.exec(x.hint ?? '')
    return m ? Number(m[2] ?? m[1]) : 1
  }
  const sum = blocks.reduce((a, x) => a + weight(x), 0) || 1
  const lines = tasks.map((x) => {
    const where = x.h ? ` under "${x.h}"` : ''
    if (x.t === 'p') return `${x.id}. p${where} (~${per((words * weight(x)) / sum)} words): ${x.hint}`
    if (x.t === 'blocks') return `${x.id}. blocks${where} (~${per((words * weight(x)) / sum)} words in all): ${x.hint}`
    if (x.t === 'tests') return `${x.id}. tests${where}: exactly ${x.n ?? 10} questions — ${x.hint}`
    if (x.t === 'list') return `${x.id}. list${where}: ${x.hint}${x.items?.length ? ` — replaces these examples: ${x.items.join(' | ')}` : ''}`
    if (x.t === 'cell') return `${x.id}. cell${where}: row "${x.row ?? ''}", column "${x.col ?? ''}"${x.hint ? ` — ${x.hint}` : ''}`
    return `${x.id}. inline${where}: ${x.lead ? `after "${x.lead}" — ` : ''}${x.hint}`
  })
  const uz = lang === 'uz' ? `\nWrite Uzbek in the standard Latin alphabet (oʻ, gʻ, sh, ch).` : ''
  return `Document: ${KIND_NAMES[kind] ?? kind}
Topic: ${topic}
Language: ${LANG_NAMES[lang] ?? 'English'}${uz}
Length: about ${pages} A4 pages in total${extra ? `\n${extra}` : ''}

Pieces to write (${tasks.length}):
${lines.join('\n')}`
}

/** The user message for rewriting a small slide document (report, portfolio, invitation). */
export function cardsPrompt({ kind, topic, lang, slides, extra }) {
  const uz = lang === 'uz' ? `\nWrite Uzbek in the standard Latin alphabet (oʻ, gʻ, sh, ch).` : ''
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
    const blocks = (Array.isArray(json.blocks) ? json.blocks : []).slice(0, 160).map(cleanBlock).filter(Boolean)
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
    const p = arr(json.p ?? (json.text ? [json.text] : null), 14, 2400)
    return p.length ? { id: task.id, p } : null
  }
  if (task.t === 'list') {
    const items = arr(json.items, 24, 420)
    return items.length ? { id: task.id, items } : null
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
