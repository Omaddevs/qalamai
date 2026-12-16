// AI presentation: Claude writes the deck one slide per line (JSON Lines), so the page can show each
// slide as soon as it is written. Every line is checked and trimmed to what our layouts can draw
// (src/editor/layouts.jsx); a line that doesn't fit becomes a plain bullet slide instead of breaking
// the deck. Pictures are looked up from Claude's English search phrase (images.js).
import { LANGS } from '../../../../shared/i18n.js'
import { convert } from '../../../../shared/alifbo.js'
import { AI_PAGE_TYPES, CHART_KINDS, SLIDE_ICONS } from '../../../../shared/slideIcons.js'
import { DESIGN_PROMPT } from '../../../../shared/aiDesign.js'
import { SCRIPTS, scriptPages, scriptSpec } from '../../../../shared/deckScripts.js'

/** Fixed slides around the plan: cover, agenda, conclusion, thanks (same as src/blueprints.js). */
export const PLAN_FIXED = 4
export const PLAN_MAX = 15

/** Content slides per plan item, e.g. 4 plan items in 10 slides → [2, 2, 1, 1] (as in src/blueprints.js). */
export function planSplit(plans, slides) {
  const content = Math.max(plans, slides - PLAN_FIXED)
  return Array.from({ length: plans }, (_, i) => Math.floor(content / plans) + (i < content % plans ? 1 : 0))
}

/** The language a deck is written in, named in English for the model. */
export const LANG_NAMES = {
  uz: 'Uzbek (Latin script)',
  'uz-cyrl': 'Uzbek (Cyrillic script)',
  ru: 'Russian',
  en: 'English',
  kk: 'Kazakh (Cyrillic script)',
  ky: 'Kyrgyz',
  tg: 'Tajik (Cyrillic script)',
  zh: 'Simplified Chinese',
  hi: 'Hindi',
  es: 'Spanish',
  fr: 'French',
  ar: 'Arabic',
  bn: 'Bengali',
  pt: 'Portuguese (Brazil)',
  ur: 'Urdu',
  id: 'Indonesian',
  de: 'German',
  ja: 'Japanese',
  tr: 'Turkish',
  ko: 'Korean',
  vi: 'Vietnamese',
  it: 'Italian',
  fa: 'Persian',
  pl: 'Polish',
  uk: 'Ukrainian',
}
export const DECK_LANGS = LANGS.map((l) => l.id)

/* ───────── prompt ───────── */

export const SYSTEM = `You write the content of presentation slides for QalamAI, an app used mostly by students and teachers in Uzbekistan and Central Asia. The app draws the design; you only supply the content as data.

OUTPUT FORMAT
Write JSON Lines: one JSON object per line, nothing else — no markdown, no code fences, no commentary, no blank lines.
Line 1 is the plan: {"outline": ["plan item 1", "plan item 2", ...]}
Every following line is one slide, in order.

SLIDE TYPES (exact field names; keep every text within its limit)
{"type":"title","title":"≤70 chars","subtitle":"≤110 chars","image":IMG}
{"type":"agenda","title":"≤40","items":["plan item", ...]}
{"type":"content","title":"≤70","bullets":["≤120", 3–5 items]}
{"type":"media","title":"≤70","text":"2–3 sentences, ≤320","bullets":["≤90", 0–3 items],"image":IMG}
{"type":"cards","title":"≤70","cards":[{"title":"≤40","text":"≤130"}, 3–4 items]}
{"type":"stats","title":"≤70","stats":[{"value":"≤10, e.g. 1370, 35%, 8 mln","label":"≤70"}, 3–4 items],"text":"one sentence ≤160"}
{"type":"process","title":"≤70","steps":[{"title":"≤35","text":"≤110"}, 3–5 items]}
{"type":"compare","title":"≤70","left":{"title":"≤35","items":["≤90", 3–4]},"right":{"title":"≤35","items":["≤90", 3–4]}}
{"type":"quote","quote":"≤220","author":"≤60"}
{"type":"statement","kicker":"≤40","text":"one strong sentence ≤180","note":"≤120"}
{"type":"bignum","kicker":"≤40","value":"≤8, e.g. 1370, 87%","label":"what the number is, ≤70","text":"≤200"}
{"type":"summary","title":"≤60","text":"the key message, ≤220","points":[{"title":"≤40","text":"≤120"}, 3–4 items]}
{"type":"kpi","title":"≤60","kpis":[{"label":"≤30","value":"≤10","delta":"change, e.g. +12% or −3 (optional)"}, 3–6 items],"text":"≤160 (optional)"}
{"type":"timeline","title":"≤60","items":[{"date":"≤12, e.g. 1991, XV century, 2020–2024","title":"≤35","text":"≤100"}, 3–6 items, in time order]}
{"type":"roadmap","title":"≤60","phases":[{"period":"≤16","title":"≤30","items":["≤50", 1–3]}, 3–4 items]}
{"type":"swot","title":"≤60","quads":[{"title":"Strengths (in the deck language)","items":["≤60", 2–3]}, then Weaknesses, Opportunities, Threats — exactly 4, in this order]}
{"type":"matrix","title":"≤60","text":"≤160","x":"horizontal axis ≤24","y":"vertical axis ≤24","quads":[{"title":"≤30","text":"≤90"}, exactly 4: top-left, top-right, bottom-left, bottom-right; top-right is the high-x high-y cell]}
{"type":"pyramid","title":"≤60","levels":[{"title":"≤30","text":"≤90"}, 3–5 items, from the top (narrowest) to the base]}
{"type":"funnel","title":"≤60","text":"≤160","stages":[{"label":"≤30","value":"≤12"}, 3–5 items, from the widest stage]}
{"type":"table","title":"≤60","head":["≤24", 2–5 columns],"rows":[["≤40", one cell per column], 2–6 rows],"hi":column index to highlight (optional)}
{"type":"problem","title":"≤60","problem":{"title":"≤30","text":"≤200"},"solution":{"title":"≤30","text":"≤200"}}
{"type":"features","title":"≤60","image":IMG,"features":[{"icon":ICON,"title":"≤30","text":"≤90"}, 3–4 items]}
{"type":"chart","kind":"bar"|"hbar"|"line"|"area"|"donut"|"pie","title":"≤60","text":"≤200","bars":[{"label":"≤20","value":"≤10, a number with its unit"}, 3–7 items]}
{"type":"photo","kicker":"≤30","title":"≤60","text":"≤160","image":IMG}
{"type":"chapter","title":"≤50","text":"≤160","image":IMG}
{"type":"end","title":"≤40","subtitle":"≤80"}

ICON is one of: ${SLIDE_ICONS.join(', ')}.

CHOOSING THE TYPE — the content decides, never the other way round. For each slide find its one key message and the shape of its content, then pick:
- a single striking figure → "bignum"; 3–6 measured indicators → "kpi" (or "stats" without changes)
- events with dates → "timeline"; plans or phases ahead → "roadmap"; steps of a method → "process"
- strengths/weaknesses/opportunities/threats → "swot"; items sorted by two criteria → "matrix"
- levels of a hierarchy (Maslow, Bloom, a food chain) → "pyramid"; stages that narrow with counts → "funnel"
- several items compared on the same attributes → "table"; two sides or before/after → "compare"
- a problem and its answer → "problem"; what a product, tool or method can do → "features"
- numbers over time → "chart" line/area (bar for few categories); ranking → hbar; parts of a whole that add up to 100% → donut/pie
- one thesis to remember → "statement"; findings in brief → "summary"; a real quotation → "quote"
- a visual subject (a place, artwork, building, nature) → "media" or "photo"; opening a big part → "chapter"
- a short explanation → "media" or "content"; 3–4 parallel ideas → "cards"
Never squeeze content into a type that does not fit it: a list is not a table, a plain idea is not a chart.

IMG is {"q":"English image search phrase, 2–5 words","alt":"a second, different English phrase for the same subject","kind":"real"|"generic"}.
- Both phrases must name the slide's own subject precisely, with the word that tells it apart from similar things: "judo throw competition", never just "martial arts" or "combat sport" (that finds boxing); "Registan Samarkand", never "old mosque".
- "real": a specific real person, place, building, artwork, animal, plant, object or event. Search phrases that find photos: for historical people use their statue, monument or portrait ("Amir Timur statue Tashkent"); for places the name and city ("Registan Samarkand").
- The title slide's image shows the topic itself, as recognisably as possible: the person's statue or portrait, the building, the object — never a street, square, park or company merely named after it.
- "generic": a general idea shown by an everyday photo ("students working on laptops", "wheat field harvest").
- Never ask for text, charts, diagrams or logos in images.

RULES
- Write every slide text in the requested language. Image search phrases are always English.
- Be correct. Use only facts you are sure of. "stats", "kpi", "bignum", "funnel" and "chart" only with well-known real figures (state the year or source in "text" when it matters); never invent numbers to fill a chart — choose another type. A "quote" slide only with a real quote whose author you know. A "donut"/"pie" chart's values must add up to about 100%.
- Write for an audience: short, clear, concrete sentences with real names, dates and examples. No filler, no repetition between slides, no emoji, no markdown symbols (*, #, **).
- Vary the layout: never the same type on two slides in a row (except "content" for the conclusion), and use as many different fitting types as the content allows — a deck of only cards and bullets looks generic.
- Follow the requested slide plan exactly: the slide count, which slides belong to which plan item, and the fixed slides.`

/** Page types the model may write (the "prefer" hint of a design is checked against this). */
export const DECK_TYPES = AI_PAGE_TYPES

/** Longest document text sent to the model (~40k tokens); longer files are cut at a paragraph. */
export const SOURCE_MAX = 150_000

/**
 * What an attached document is: the content to retell ('material'), the assignment the deck must
 * fulfil ('brief'), or a project proposal to present ('proposal').
 */
export const SOURCE_ROLES = ['material', 'brief', 'proposal']
/** How many documents one deck may be made from (a brief, its proposal and material). */
export const SOURCES_MAX = 4
export const NEEDS_MAX = 12

/* ───────── reading a brief (before the deck) ───────── */

/** Longest brief text the analysis reads (~10k tokens): a brief is a page or two, not a book. */
export const BRIEF_MAX = 40_000

export const BRIEF_SYSTEM = `You read documents that students and teachers attach before QalamAI writes a presentation, and you say what the presentation must be. Answer with one JSON object and nothing else — no markdown, no code fences, no commentary.

{"kind":"brief" | "proposal" | "material",
 "summary":"one sentence: what is asked, ≤200 chars",
 "topic":"the presentation topic if the document fixes one, else \\"\\" (≤150 chars)",
 "topics":["3 good topics to choose from, only when the document leaves the topic open (≤100 chars each)"],
 "slides":number of slides it asks for, or null,
 "outline":["the content sections the presentation must have, in order, short (≤60 chars each), 2–15 items"],
 "needs":["each concrete requirement, short (≤140 chars): required parts, elements (a chart, a case study, a list of sources), limits, style, audience — not deadlines or how to hand it in; at most 12"],
 "audience":"who will watch it, ≤100 chars, or \\"\\""}

KIND
- "brief": an assignment, task, terms of reference or grading rubric — it says what to make, not the content itself.
- "proposal": a project proposal or plan to present (problem, solution, plan, budget, results).
- "material": ordinary content (an article, a chapter, lecture notes) — then outline its main sections and leave needs empty.

OUTLINE
- Only the content sections. The app adds the title slide, the agenda, the conclusion and the thank-you slide itself, so never list a title page, "Conclusion" or "Thank you" as a section.
- If a list of sources / references is required, make it the last outline item.
- A proposal: follow its own structure, or problem → solution → implementation → resources → expected results.
- Read the whole document, including grading criteria: what earns marks must show up in the outline or the needs.

Write every text in the language asked for, whatever the document's language.`

/** Several documents read together (a brief with its proposal, and material): one analysis for one deck. */
const BRIEF_TOGETHER = `
The documents belong to ONE presentation. Read them together:
- a brief (assignment, rubric) says what the presentation must be; a proposal is the student's own project; material is content to draw facts from.
- With a brief and a proposal: "kind" is "brief"; "topic" is the proposal's project; "outline" is the structure the brief demands, filled with the proposal's subject; "needs" are the brief's requirements, plus what the proposal promises that the brief asks to show.
- With only a proposal and material: "kind" is "proposal"; outline the proposal's own structure.
- "summary" says in one sentence what the presentation will be, naming both documents' roles.`

/** The analysis request: the brief's text (or several documents with their roles) and the answer language. */
export function briefPrompt({ text, docs = null, lang }) {
  if (docs?.length) {
    const uz = lang === 'uz' ? `\nWrite Uzbek in the standard Latin alphabet (oʻ, gʻ, sh, ch).` : ''
    const tag = (r) => (r === 'brief' ? 'brief' : r === 'proposal' ? 'proposal' : 'document')
    let left = BRIEF_MAX
    const parts = docs.map((d) => {
      const body = d.text.slice(0, Math.max(0, Math.floor(left / 1)))
      left -= body.length
      return `<${tag(d.role)} name="${String(d.name).replace(/"/g, "'")}">\n${body}\n</${tag(d.role)}>`
    })
    return `${parts.join('\n\n')}
${BRIEF_TOGETHER}

Answer language: ${LANG_NAMES[lang] ?? 'English'}.${uz}`
  }
  const uz = lang === 'uz' ? ' Use the standard Uzbek Latin alphabet (oʻ, gʻ, sh, ch).' : ''
  return `<document>
${text.slice(0, BRIEF_MAX)}
</document>

Answer language: ${LANG_NAMES[lang] ?? 'English'}.${uz}`
}

// i18n-ignore (the app adds the conclusion and thank-you slides itself: a section named so would repeat them)
const FIXED_SECTION = /^\s*(\d+[.)]\s*)?(xulosa(?:lar)?|хулоса(?:лар)?|conclusions?|заключение|выводы|итоги|қорытынды|корутунду|summary and conclusion|kesimpulan|sonuç|fazit|conclusione|conclusión|conclusão|conclusie|wnioski|висновки|结论|結論|결론|خلاصه|الخلاصة|خاتمة|نتیجه‌گیری|निष्कर्ष|উপসংহার|kết luận|thank you|rahmat|спасибо)(\s+(va|and|и|және|жана|ва|y|et|und|e|i|ve|dan)\s+\S+)?[\s.:!]*$/iu

/** The model's analysis, checked and trimmed; null when it is not an object. */
export function cleanBrief(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const n = Math.round(Number(raw.slides))
  return {
    kind: SOURCE_ROLES.includes(raw.kind) ? raw.kind : 'brief',
    summary: str(raw.summary, 220),
    topic: str(raw.topic, 160),
    topics: list(raw.topics, 0, 3, 110),
    slides: Number.isFinite(n) && n > 0 ? Math.min(30, Math.max(5, n)) : null,
    outline: list(raw.outline, 0, PLAN_MAX + 2, 70).filter((x) => !FIXED_SECTION.test(x)).slice(0, PLAN_MAX),
    needs: list(raw.needs, 0, NEEDS_MAX, 150),
    audience: str(raw.audience, 110),
  }
}

/** The first JSON object in a reply (a model may wrap it in a fence or a sentence). */
export function parseObject(text) {
  const s = String(text ?? '')
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    return JSON.parse(s.slice(a, b + 1))
  } catch {
    return null
  }
}

/** The deck's closing check against the brief → [{ need, ok, slide? }], or null. */
export function cleanCheck(raw, total) {
  if (!Array.isArray(raw?.check)) return null
  const items = raw.check
    .map((x) => {
      const need = str(x?.need, 100)
      if (!need) return null
      const slide = Math.round(Number(x.slide))
      return { need, ok: x.ok !== false, ...(slide >= 1 && slide <= total ? { slide } : {}) }
    })
    .filter(Boolean)
    .slice(0, NEEDS_MAX)
  return items.length ? items : null
}

/**
 * The user message: topic, language, and the exact slide plan. With `source` (a document read in the
 * browser) the deck retells that document and its sections become the plan.
 * A 'brief' source is the task, not the content; a 'proposal' is presented and defended.
 * @param {{ topic: string, plans: number, slides: number, lang: string, source?: { name: string, text: string, role?: string, outline?: string[], needs?: string[] } }} o
 */
/** Writing in the deck's own words: nothing copied from the documents or from the usual sources. */
export const ORIGINAL_RULE = `ORIGINALITY (anti-plagiarism): write every sentence in your own words. Never copy a sentence, or a run of more than five consecutive words, from the documents or from well-known texts (encyclopedias, textbooks, websites) — paraphrase, restructure and synthesise instead. Names, terms, titles, numbers and dates stay exact; a real quotation is allowed only on a "quote" slide, with its author. Vary sentence openings; no stock phrases.`

/** Several documents of one deck, each with its role → the prompt's document part. */
function sourcesBlock(docs, { topic, plan, needs }) {
  const tag = (r) => (r === 'brief' ? 'brief' : r === 'proposal' ? 'proposal' : 'document')
  const blocks = docs.map((d) => `<${tag(d.role)} name="${d.name.replace(/"/g, "'")}">\n${d.text}\n</${tag(d.role)}>`).join('\n\n')
  const has = (r) => docs.some((d) => (d.role ?? 'material') === r)
  const material = has('material')
  let how
  if (has('brief') && has('proposal')) {
    how = `These documents belong together. The brief is the assignment — the task, its requirements and grading — not the content. The proposal is the student's own project. Make the presentation of the proposal's project that fulfils the brief: follow the structure and the elements the brief asks for and fill them with the proposal's own facts, names and numbers (never invent numbers the proposal does not give). Where the brief asks for something neither document provides, use correct general knowledge, or a short placeholder in square brackets for data only the student has. Do not retell or describe the assignment on the slides.${material ? ' The other documents are supporting material: use their facts where they fit.' : ''}`
  } else if (has('brief')) {
    how = `The brief is the assignment — the task, not the content. Make the presentation that fulfils it.${material ? ' Build it from the other documents first (their facts, names, numbers), adding correct knowledge only where the brief needs more.' : ''} Do not retell or describe the assignment on the slides; where only the student can supply data, put a short placeholder in square brackets.`
  } else if (has('proposal')) {
    how = `Present and defend the proposal's project to a committee or investors: the problem, the solution, how it will be done, the resources and the expected results. Use the proposal's own facts and numbers; do not invent numbers it does not give.${material ? ' Use the other documents as supporting evidence.' : ''}`
  } else {
    how = 'Make one presentation from these documents together: combine what they say, in a logical order, without repeating the same point. Use their facts, names, numbers and examples; do not add facts that are not in them, except common knowledge needed to explain.'
  }
  return `${blocks}

${how} If a document is in another language, translate into the deck language.
${needs}${plan}${topic ? '' : 'Take the presentation topic from the documents.\n'}
`
}

/**
 * A scripted design (shared/deckScripts.js) draws every page with its own composition: the model
 * writes exactly the script's pages, in order, with the counts each one draws.
 */
export const SCRIPT_RULES = `FIXED DESIGN: this design draws every page with its own fixed composition. For these slides the page types and their fields are given below instead of the usual SLIDE TYPES — write exactly that type on exactly that slide, fill every field, and give exactly the number of items asked (never fewer, never more). Never use another type.
- Every text is about the topic, specific and correct; titles are short section names without numbering.
- "tag" is a short label for the page, like a rubric. "kicker" names the deck's field. The cover's "mark" is the ICON that best stands for the deck's subject (trophy for a sport, book for literature, science for chemistry …): it is shown on every page.
- Every IMG shows this page's own subject (for a list item: that item's own subject), so pictures differ from page to page and within a page; for a person, place, sport or object use the precise name.
- Figures ("value"): only real figures, years, dates or counts you are sure of — a founding year, a number of members, a record — never invented percentages.`

/** The slide plan of a scripted deck: the cover, the script's pages spread over the plan items, the closing page. */
/**
 * The plan item each page of a scripted deck is about (1 … plans), 0 for the cover, the contents page
 * and the closing page: the body pages are spread over the plan items in order (8 over 3 → 3, 3, 2).
 */
export function scriptOwners(script, plans, slides) {
  const kinds = scriptPages(script, slides)
  if (!kinds) return []
  const body = kinds.length - 2 - kinds.filter((k) => k === 'contents').length
  const per = Array.from({ length: plans }, (_, i) => Math.floor(body / plans) + (i < body % plans ? 1 : 0))
  const owner = per.flatMap((c, i) => Array(c).fill(i + 1))
  let k = 0
  return kinds.map((kind, i) => (i === 0 || i === kinds.length - 1 || kind === 'contents' ? 0 : (owner[k++] ?? plans)))
}

export function scriptLines(script, plans, slides) {
  const kinds = scriptPages(script, slides)
  const owners = scriptOwners(script, plans, slides)
  return kinds.map((kind, i) => {
    // the contents page lists exactly the plan items
    const spec = kind === 'contents' ? scriptSpec(script, kind).replace(/exactly \d+/, `exactly ${plans}`) : scriptSpec(script, kind)
    if (i === 0) return `1. the cover — ${spec}`
    if (i === kinds.length - 1) return `${i + 1}. the closing page — ${spec}`
    if (kind === 'contents') return `${i + 1}. the contents page: its items are the plan items, in order — ${spec}`
    const item = owners[i]
    const first = owners[i - 1] !== item
    return `${i + 1}. about plan item ${item}${first ? ' (its first page: its title names the plan item)' : ''} — ${spec}`
  })
}

/**
 * @param {{ topic: string, plans: number, slides: number, lang: string, source?: object, sources?: object[],
 *   outline?: string[], needs?: string[], prefer?: string[], design?: boolean, original?: boolean }} o
 *   sources: several documents with their roles (a brief with its proposal …); design: the AI also
 *   designs the deck (a design line before the outline); original: the anti-plagiarism rule.
 */
export function deckPrompt({ topic, plans, slides, lang, source = null, sources = null, outline = null, needs: needList = null, prefer = [], design = false, original = false, script = null }) {
  if (sources?.length === 1 && !source) source = { ...sources[0], outline: outline ?? sources[0].outline, needs: needList ?? sources[0].needs }
  const many = sources?.length > 1 ? sources : null
  const split = planSplit(plans, slides)
  const total = script ? slides : split.reduce((a, b) => a + b, 0) + PLAN_FIXED
  const lines = script ? scriptLines(script, plans, slides) : [
    `1. "title": the presentation title (the topic, well phrased) and a one-line subtitle; with an image.`,
    `2. "agenda": the ${plans} plan items, exactly as in the outline line.`,
  ]
  let n = script ? total - 1 : 3
  if (!script) split.forEach((count, i) => {
    const range = count === 1 ? `${n}` : `${n}–${n + count - 1}`
    lines.push(`${range}. plan item ${i + 1} (${count} slide${count > 1 ? 's' : ''}); the first of them is titled "${i + 1}. <plan item ${i + 1}>"; choose the best type for each.`)
    n += count
  })
  if (!script) {
    const content = split.reduce((a, b) => a + b, 0)
    const media = Math.min(content, Math.max(1, Math.ceil(content * 0.45)))
    lines.push(`Pictures: at least ${media} of the ${content} plan-item slides carry an image ("media", "photo", "chapter" or "features"), spread over the deck; most of them "media".`)
    lines.push(`${n}. "content": the conclusion — title the word for "Conclusion" in the deck language, 3–5 key takeaways.`)
    lines.push(`${n + 1}. "end": "Thank you for your attention!" and "Questions?" in the deck language.`)
  }
  const uz = lang === 'uz' ? `\nWrite Uzbek in the standard Latin alphabet (oʻ, gʻ, sh, ch).` : ''
  const role = many ? (many.some((d) => d.role === 'brief') ? 'brief' : 'material') : SOURCE_ROLES.includes(source?.role) ? source.role : 'material'
  const name = source?.name.replace(/"/g, "'")
  const planItems = many ? outline : source?.outline
  const needItems = many ? needList : source?.needs
  const plan = planItems?.length ? `The plan items are, in this order (phrase them in the deck language, short): ${planItems.map((x) => `"${x}"`).join('; ')}.\n` : ''
  const needs = needItems?.length ? `Requirements of the brief — meet every one of them:\n${needItems.map((x) => `- ${x}`).join('\n')}\n` : ''
  if (role === 'brief') {
    lines.push(`${n + 2}. After the last slide, one more line — the check against the brief: {"check":[{"need":"requirement, ≤80 chars","ok":true,"slide":slide number}, one item per requirement]}. "ok" is false only where the student must still add something themselves.`)
  }
  const doc = many
    ? sourcesBlock(many, { topic, plan, needs })
    : !source
    ? ''
    : role === 'brief'
      ? `<brief name="${name}">
${source.text}
</brief>

The document above is the assignment brief — the task a student was given — not the content. Do not retell the brief and do not describe the assignment on the slides. Write the presentation that fulfils it: on its topic, with the sections and elements it asks for, for its audience, in its style and tone. The content comes from your own knowledge: correct, specific facts. Where the brief asks for something only the student can supply (their own survey or experiment results, personal or company-internal data), put a short placeholder in square brackets on that slide, e.g. "[your survey results]", instead of inventing it.
${needs}${plan}${topic ? '' : 'Take the presentation topic from the brief.\n'}
`
      : `<document name="${name}">
${source.text}
</document>

${role === 'proposal' ? 'The document above is a project proposal. Make the presentation that presents and defends this project to a committee or investors: the problem, the solution, how it will be done, the resources and the expected results — in the order of the plan. Use the proposal\'s own facts, names, numbers and figures; do not invent numbers it does not give.' : 'Make the presentation from the document above. Use its content: its facts, names, numbers, examples and order. Do not add facts that are not in the document, except common knowledge needed to explain it.'} If the document is in another language, translate into the deck language.
${needs}${plan}${topic ? '' : 'Take the presentation title from the document.\n'}
`
  const fav = script ? [] : prefer.filter((x) => DECK_TYPES.includes(x) && !['title', 'agenda', 'end'].includes(x))
  const look = design && !script ? `\n\n${DESIGN_PROMPT}\nSo the output starts with the design line, then the outline line, then the slides.` : script ? `\n\n${SCRIPT_RULES}` : ''
  const own = original ? `\n\n${ORIGINAL_RULE}` : ''
  return `${doc}Topic: ${topic || '(take it from the document)'}
Deck language: ${LANG_NAMES[lang] ?? 'English'}${uz}${design ? '' : fav.length ? `\nDesign: the chosen design is made for ${fav.map((x) => `"${x}"`).join(', ')} pages — prefer them wherever the content truly fits; never force content into them.` : ''}${look}${own}
Plan items: ${plans}${script ? ' (the outline line lists them; the pages below are spread over them in order)' : ''}
Slides: exactly ${total}, in this order:
${lines.join('\n')}`
}

/** The user turn that makes a deck that stopped early go on: only the slides still missing. */
export const continuePrompt = (have, total) =>
  `You stopped after slide ${have}, but the deck must have exactly ${total} slides. Write slides ${have + 1}–${total} now: the same order, types and line format as asked above, one line per slide, nothing else. Do not repeat earlier slides, the design line or the outline line.`

/* ───────── checking a slide ───────── */

const str = (v, max) => {
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  let s = String(v).replace(/[*#`]+/g, '').replace(/\s+/g, ' ').trim()
  if (s.length > max) {
    const cut = s.slice(0, max)
    s = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.7)).replace(/[,;:–—-]\s*$/, '')}…`
  }
  return s
}
const list = (v, min, max, len) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : []).filter((_, i, a) => a.length >= min)
const objs = (v, min, max, shape) => {
  const out = (Array.isArray(v) ? v : [])
    .map((x) => (x && typeof x === 'object' ? shape(x) : null))
    .filter((x) => x && Object.values(x).every(Boolean))
    .slice(0, max)
  return out.length >= min ? out : null
}
const img = (v) => {
  if (!v || typeof v !== 'object') return null
  const q = str(v.q, 100)
  const alt = str(v.alt, 100)
  return q ? { q, ...(alt && alt !== q ? { alt } : {}), kind: v.kind === 'real' ? 'real' : 'generic' } : null
}

/** A fallback bullet slide from whatever texts a broken slide had. */
function asContent(raw) {
  const texts = []
  const walk = (v) => {
    if (typeof v === 'string') texts.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => !NOT_TEXT.has(k) && k !== 'title' && walk(x))
  }
  walk(raw)
  return { type: 'content', title: str(raw?.title, 70), bullets: texts.map((x) => str(x, 120)).filter(Boolean).slice(0, 5) }
}

/**
 * A model line → a slide our layouts can draw (plus `_img`, the picture to look up), or null.
 */
export function cleanSlide(raw, script = null) {
  if (!raw || typeof raw !== 'object') return null
  // a design described by page shapes (shared/deckScripts.js) checks its pages against them
  const shape = SCRIPTS[script]?.shapes?.[raw.type]
  if (shape) {
    const imgs = []
    const out = cleanShape(raw, shape, '', imgs)
    if (out) return { type: raw.type, ...out, ...(imgs.length ? { _imgs: imgs } : {}) }
    const c = asContent(raw)
    return c.bullets.length || c.title ? c : null
  }
  const title = str(raw.title, 70)
  switch (raw.type) {
    case 'title': {
      // a scripted cover also has the deck's field (kicker) and a fact card (badge)
      const badge = raw.badge && typeof raw.badge === 'object' ? { title: str(raw.badge.title, 26), text: str(raw.badge.text, 120) } : null
      return {
        type: 'title', title: title || '…', subtitle: str(raw.subtitle, 110), image: null, _img: img(raw.image),
        ...(raw.kicker ? { kicker: str(raw.kicker, 32) } : {}),
        ...(badge?.title && badge.text ? { badge } : {}),
      }
    }
    case 'agenda': {
      const items = list(raw.items, 1, PLAN_MAX, 80)
      return items.length ? { type: 'agenda', title: str(raw.title, 40), items } : null
    }
    case 'media': {
      const text = str(raw.text, 320)
      if (!text && !raw.bullets?.length) break
      const bullets = list(raw.bullets, 1, 3, 90)
      return { type: 'media', title, text, ...(bullets.length ? { bullets } : {}), image: null, side: 'right', _img: img(raw.image) }
    }
    case 'cards': {
      const cards = objs(raw.cards, 2, 4, (c) => ({ title: str(c.title, 40), text: str(c.text, 130) }))
      if (cards) return { type: 'cards', title, cards }
      break
    }
    case 'stats': {
      const stats = objs(raw.stats, 2, 4, (s) => ({ value: str(s.value, 12), label: str(s.label, 70) }))
      if (stats) return { type: 'stats', title, stats, text: str(raw.text, 160) }
      break
    }
    case 'process': {
      const steps = objs(raw.steps, 2, 5, (s) => ({ title: str(s.title, 35), text: str(s.text, 110) }))
      if (steps) return { type: 'process', title, steps }
      break
    }
    case 'compare': {
      const side = (s) => (s && typeof s === 'object' ? { title: str(s.title, 35), items: list(s.items, 1, 4, 90) } : null)
      const left = side(raw.left)
      const right = side(raw.right)
      if (left?.title && left.items.length && right?.title && right.items.length) return { type: 'compare', title, left, right }
      break
    }
    case 'quote': {
      const quote = str(raw.quote, 220)
      if (quote) return { type: 'quote', quote, author: str(raw.author, 60) }
      break
    }
    case 'statement': {
      const text = str(raw.text, 180)
      if (text) return { type: 'statement', kicker: str(raw.kicker, 40), text, note: str(raw.note, 120) }
      break
    }
    case 'bignum': {
      const value = str(raw.value, 10)
      const label = str(raw.label, 70)
      if (value && label && /\d/.test(value)) return { type: 'bignum', kicker: str(raw.kicker, 40), value, label, text: str(raw.text, 200) }
      break
    }
    case 'summary': {
      const points = objs(raw.points, 2, 4, (p) => ({ title: str(p.title, 40), text: str(p.text, 120) }))
      const text = str(raw.text, 220)
      if (points && text) return { type: 'summary', title, text, points }
      break
    }
    case 'kpi': {
      const kpis = objs(raw.kpis, 2, 6, (k) => ({ label: str(k.label, 30), value: str(k.value, 10) }))
      if (kpis) {
        // the change is optional: keep it where the model gave one
        raw.kpis.slice(0, kpis.length).forEach((k, i) => {
          const delta = str(k?.delta, 10)
          if (delta) kpis[i].delta = delta
        })
        return { type: 'kpi', title, kpis, ...(raw.text ? { text: str(raw.text, 160) } : {}) }
      }
      break
    }
    case 'timeline': {
      const items = objs(raw.items, 3, 6, (x) => ({ date: str(x.date, 14), title: str(x.title, 35), text: str(x.text, 100) }))
      if (items) return { type: 'timeline', title, items }
      break
    }
    case 'roadmap': {
      const phases = objs(raw.phases, 2, 4, (x) => ({ period: str(x.period, 16), title: str(x.title, 30) }))
      if (phases) {
        phases.forEach((ph, i) => (ph.items = list(raw.phases[i]?.items, 0, 3, 50)))
        return { type: 'roadmap', title, phases }
      }
      break
    }
    case 'swot': {
      const quads = Array.isArray(raw.quads) ? raw.quads.slice(0, 4).map((q) => ({ title: str(q?.title, 30), items: list(q?.items, 1, 3, 60) })) : []
      if (quads.length === 4 && quads.every((q) => q.title && q.items.length)) return { type: 'swot', title, quads }
      break
    }
    case 'matrix': {
      const quads = objs(raw.quads, 4, 4, (q) => ({ title: str(q.title, 30), text: str(q.text, 90) }))
      const x = str(raw.x, 24)
      const y = str(raw.y, 24)
      if (quads && x && y) return { type: 'matrix', title, text: str(raw.text, 160), x, y, quads }
      break
    }
    case 'pyramid': {
      const levels = objs(raw.levels, 3, 5, (l) => ({ title: str(l.title, 30), text: str(l.text, 90) }))
      if (levels) return { type: 'pyramid', title, levels }
      break
    }
    case 'funnel': {
      const stages = objs(raw.stages, 3, 5, (x) => ({ label: str(x.label, 30), value: str(x.value, 12) }))
      if (stages) return { type: 'funnel', title, text: str(raw.text, 160), stages }
      break
    }
    case 'table': {
      const head = list(raw.head, 2, 5, 24)
      const rows = (Array.isArray(raw.rows) ? raw.rows : [])
        .filter(Array.isArray)
        .slice(0, 6)
        .map((r) => head.map((_, c) => str(r[c], 40) || '—'))
        .filter((r) => r.some((x) => x !== '—'))
      if (head.length >= 2 && rows.length >= 2) {
        const hi = Number.isInteger(raw.hi) && raw.hi >= 0 && raw.hi < head.length ? raw.hi : undefined
        return { type: 'table', title, head, rows, ...(hi != null ? { hi } : {}), ...(raw.note ? { note: str(raw.note, 120) } : {}) }
      }
      break
    }
    case 'problem': {
      const side = (v) => (v && typeof v === 'object' ? { title: str(v.title, 30), text: str(v.text, 200) } : null)
      const problem = side(raw.problem)
      const solution = side(raw.solution)
      if (problem?.title && problem.text && solution?.title && solution.text) return { type: 'problem', title, problem, solution }
      break
    }
    case 'features': {
      const features = objs(raw.features, 3, 4, (f) => ({ title: str(f.title, 30), text: str(f.text, 90) }))
      if (features) {
        const asked = features.map((_, i) => String(raw.features[i]?.icon ?? '').toLowerCase())
        features.forEach((f, i) => {
          // an unknown name gets an icon no other card of the page uses
          f.icon = SLIDE_ICONS.includes(asked[i]) ? asked[i] : SLIDE_ICONS.find((n) => !asked.includes(n) && !features.some((g) => g.icon === n))
        })
        return { type: 'features', title, image: null, features, _img: img(raw.image) }
      }
      break
    }
    case 'chart': {
      const bars = objs(raw.bars, 2, 7, (b) => ({ label: str(b.label, 20), value: str(b.value, 10) }))
      // a chart needs numbers: values without one would draw an empty plot
      if (bars && bars.every((b) => /\d/.test(b.value))) {
        const kind = CHART_KINDS.includes(raw.kind) ? raw.kind : 'bar'
        return { type: 'chart', kind, title, text: str(raw.text, 200), bars }
      }
      break
    }
    case 'photo':
      if (title) return { type: 'photo', kicker: str(raw.kicker, 30), title: str(raw.title, 60), text: str(raw.text, 160), image: null, _img: img(raw.image) }
      break
    case 'chapter': {
      if (!title) break
      // "2. Causes" → the number goes to the big numeral, the words stay the title
      const m = /^(\d{1,2})[.)]\s*(.+)$/.exec(title)
      return { type: 'chapter', title: str(m ? m[2] : title, 50), text: str(raw.text, 160), image: null, ...(m ? { num: Number(m[1]) } : {}), _img: img(raw.image) }
    }
    case 'end': {
      // a scripted closing page also has a picture and two or three closing lines
      const points = list(raw.points, 1, 3, 70)
      const pic = img(raw.image)
      return { type: 'end', title: title || '…', subtitle: str(raw.subtitle, 80), ...(points.length ? { points } : {}), ...(pic ? { image: null, _img: pic } : {}) }
    }
    case 'mosaic': {
      const cards = objs(raw.cards, 2, 2, (c) => ({ title: str(c.title, 34), text: str(c.text, 100) }))
      if (!cards) break
      const pics = (Array.isArray(raw.images) ? raw.images : []).slice(0, 2).map(img)
      return {
        type: 'mosaic', title, tag: str(raw.tag, 38), lead: str(raw.lead, 70), text: str(raw.text, 280), cards, images: [null, null],
        _imgs: pics.map((p, i) => p && { ...p, path: `images.${i}` }).filter(Boolean),
      }
    }
    case 'valuegrid': {
      const stats = objs(raw.stats, 3, 4, (x) => ({ value: str(x.value, 9), label: str(x.label, 26), text: str(x.text, 90) }))
      if (!stats) break
      stats.forEach((x, i) => (x.points = list(raw.stats[i]?.points, 0, 2, 30)))
      return { type: 'valuegrid', title, tag: str(raw.tag, 38), stats, image: null, _img: img(raw.image) }
    }
    case 'segments': {
      const cards = objs(raw.cards, 3, 5, (c) => ({ title: str(c.title, 22), text: str(c.text, 80) }))
      if (cards) return { type: 'segments', title, sub: str(raw.sub, 40), cards }
      break
    }
    case 'overlay': {
      const cards = objs(raw.cards, 2, 3, (c) => ({ title: str(c.title, 34), text: str(c.text, 110) }))
      if (!cards) break
      const stat = raw.stat && typeof raw.stat === 'object' ? { value: str(raw.stat.value, 10), label: str(raw.stat.label, 54) } : null
      return {
        type: 'overlay', title: str(raw.title, 50), tag: str(raw.tag, 38), text: str(raw.text, 280), cards, image: null, _img: img(raw.image),
        ...(stat?.value && stat.label ? { stat } : {}),
        ...(raw.note ? { note: str(raw.note, 44) } : {}),
      }
    }
    case 'rows': {
      const items = objs(raw.items, 3, 4, (x) => ({ title: str(x.title, 30), text: str(x.text, 100) }))
      if (!items) break
      const pics = items.map((_, i) => img(raw.items[i]?.image))
      items.forEach((x) => (x.image = null))
      return {
        type: 'rows', title, tag: str(raw.tag, 38), text: str(raw.text, 440), items,
        // each row's picture is about that row: the judge is told which one
        _imgs: pics.map((p, i) => p && { ...p, path: `items.${i}.image`, about: items[i].title }).filter(Boolean),
      }
    }
    case 'resources': {
      const stats = objs(raw.stats, 2, 2, (x) => ({ value: str(x.value, 10), title: str(x.title, 34), text: str(x.text, 100) }))
      if (!stats) break
      return {
        type: 'resources', title, sub: str(raw.sub, 40), lead: str(raw.lead, 90), subhead: str(raw.subhead, 38), text: str(raw.text, 260),
        stats, image: null, _img: img(raw.image),
      }
    }
    case 'showcase': {
      const cards = objs(raw.cards, 2, 3, (c) => ({ title: str(c.title, 30), text: str(c.text, 110) }))
      if (cards) return { type: 'showcase', title, tag: str(raw.tag, 38), cards, image: null, _img: img(raw.image) }
      break
    }
    case 'content': {
      const bullets = list(raw.bullets, 1, 6, 120)
      if (bullets.length) return { type: 'content', title, bullets }
      break
    }
  }
  const c = asContent(raw)
  return c.bullets.length || c.title ? c : null
}

/**
 * A value checked against its shape (see shared/deckScripts.js): texts cut to length, pictures asked
 * for at their place (collected into `imgs`, the field left empty), icon names from the list, lists
 * of the asked length (one short is accepted). Returns undefined when a list is too short.
 */
export function cleanShape(v, shape, path, imgs, about = '') {
  if (shape === 'img') {
    const want = img(v)
    if (want) imgs.push({ ...want, path: path || 'image', ...(about ? { about } : {}) })
    return null
  }
  if (shape === 'icon') {
    const name = String(v ?? '').toLowerCase()
    return SLIDE_ICONS.includes(name) ? name : SLIDE_ICONS[(path.length * 7) % SLIDE_ICONS.length]
  }
  if (shape === 'pct') {
    const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')))
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50
  }
  if (typeof shape === 'number') return str(v, shape)
  if (shape && typeof shape === 'object' && 'max' in shape) return str(v, shape.max)
  const at = (k) => (path ? `${path}.${k}` : String(k))
  if (Array.isArray(shape)) {
    const [n, item] = shape
    const list = (Array.isArray(v) ? v : []).slice(0, n)
    const out = []
    for (let i = 0; i < list.length; i++) {
      const name = list[i] && typeof list[i] === 'object' ? str(list[i].title ?? list[i].label ?? '', 40) : ''
      const x = cleanShape(list[i], item, at(i), imgs, name)
      if (x === undefined) return undefined
      if (x !== '' && x !== null || item === 'img') out.push(x)
    }
    return out.length >= Math.max(1, n - 1) ? out : undefined
  }
  const src = v && typeof v === 'object' ? v : {}
  const out = {}
  for (const [k, sub] of Object.entries(shape)) {
    const x = cleanShape(src[k], sub, at(k), imgs, about)
    if (x === undefined) return undefined
    out[k] = x
  }
  return out
}

// fields that hold ids, not words: the alphabet converter must not touch them ('shield' → 'şield')
const NOT_TEXT = new Set(['type', 'side', '_img', '_imgs', 'image', 'images', 'kind', 'icon', 'glyphs', 'hi', 'num', 'mark'])

/** Every text in a slide through fn (for the Uzbek alphabet). */
export function mapTexts(v, fn) {
  if (typeof v === 'string') return fn(v)
  if (Array.isArray(v)) return v.map((x) => mapTexts(x, fn))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, NOT_TEXT.has(k) ? x : mapTexts(x, fn)]))
  return v
}

/** The deck's texts in the alphabet the app uses (Uzbek: the new Latin letters Ö Ğ Ş Ç). */
export const localize = (lang) => (lang === 'uz' ? (v) => mapTexts(v, (s) => convert(s.replace(/[‘’ʼ`]/g, 'ʻ'), 'old', 'new')) : (v) => v)

/* ───────── reading the stream ───────── */

/** Splits streamed text into complete lines; the last partial line waits for more text. */
export function lineReader(onLine) {
  let buf = ''
  return {
    push(text) {
      buf += text
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (line) onLine(line)
      }
    },
    end() {
      const line = buf.trim()
      buf = ''
      if (line) onLine(line)
    },
  }
}

/**
 * Like lineReader, but for JSON Lines from the model: a JSON line the model broke in two (a raw line break
 * inside a string) is joined with the lines after it until it reads, so the slide is not lost.
 * onJson gets each object; onBad each line that never became one.
 */
export function jsonLineReader(onJson, onBad = () => {}) {
  let held = ''
  const reader = lineReader((line) => {
    if (held) {
      const joined = parseLine(`${held} ${line}`)
      if (joined) {
        held = ''
        return onJson(joined, line)
      }
      const alone = parseLine(line)
      if (alone) {
        onBad(held)
        held = ''
        return onJson(alone, line)
      }
      if (held.length + line.length < 20_000) {
        held = `${held} ${line}`
        return
      }
      onBad(held)
      held = ''
    }
    const json = parseLine(line)
    if (json) return onJson(json, line)
    if (line.replace(/^```(?:json)?/, '').trim().startsWith('{')) held = line
    else onBad(line)
  })
  return {
    push: reader.push,
    end() {
      reader.end()
      if (held) onBad(held)
      held = ''
    },
  }
}

/** One model line → parsed JSON or null (tolerates a stray code fence or trailing comma). */
export function parseLine(line) {
  const s = line.replace(/^```(?:json)?/, '').replace(/```$/, '').trim().replace(/,$/, '')
  if (!s.startsWith('{')) return null
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}
