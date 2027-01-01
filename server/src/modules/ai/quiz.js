// «Test yaratiş»: the model writes a university-grade multiple-choice test, one question per line
// (JSON Lines), so the questions show up in the teacher's browser while the rest are still written.
// The key is checked here (one right option, options distinct) and the options are shuffled, so the
// right answer is not always where the model likes to put it.
import { randomInt } from 'node:crypto'
import { LANG_NAMES } from './deck.js'

export const QUIZ_SYSTEM = `You are a senior university examiner who writes tests for higher education institutions (OTM) of Uzbekistan, following the State Educational Standards and the way official exam tests are built. Every test you write could be used in a real oraliq or yakuniy nazorat, so the answer key must be beyond doubt.

What a good question is:
- It checks one clear piece of knowledge or reasoning from the subject: definitions, facts, causes and effects, comparisons, applying a rule or formula to a case, reading a short situation. Mix the levels of thinking (remember → understand → apply → analyse), weighted by the requested difficulty.
- The stem is a complete, exact question or an incomplete statement that reads naturally, in correct academic language. No ambiguity, no trick wording, no double negatives, no "which is NOT" unless it is clearly marked in capitals (EMAS / НЕ / NOT).
- Exactly ONE option is correct; every other option is definitely wrong for someone who knows the subject, yet plausible for someone who does not (typical mistakes, near terms, neighbouring dates and numbers). Options are similar in length and form, and do not repeat the stem's words in a way that gives the answer away.
- Never use "All of the above", "None of the above", "A and B", "Barcha javoblar to'g'ri" or any option that refers to other options.
- Facts, dates, names, numbers and formulas must be correct and current. If the topic is a subject with formulas, write them in plain text (x^2, H2O, √, π, ≤) — no LaTeX.
- Questions do not repeat each other and together cover the whole topic (or the whole document) evenly, not only its beginning.
- When a source document is given, every question must be answerable from that document alone, and its facts come from it; do not invent details the document does not contain.

Output format — one JSON object per line, nothing else (no prose, no numbering, no code fences):
{"q":"the question","o":["option","option",…],"a":<index of the correct option, from 0>,"e":"one short sentence: why this answer is right","d":"easy|medium|hard"}
Options are written without letters (no "A)", "B."). Last line: {"end":true,"title":"a short title of the test","subject":"the academic subject (fan) it belongs to"}`

const LEVEL_RULES = {
  easy: 'Difficulty: mostly easy (recall and basic understanding), a few medium.',
  medium: 'Difficulty: mostly medium (understanding and application), some easy and some hard.',
  hard: 'Difficulty: mostly hard (application, analysis, multi-step reasoning), some medium.',
  mixed: 'Difficulty: a balanced mix — about 30% easy, 45% medium, 25% hard.',
}

/**
 * The user message. `source`: a document's text (the test is built on it); `avoid`: questions already
 * written (a second round writes only new ones).
 */
export function quizPrompt({ topic = '', subject = '', source = '', sourceName = '', count, options, level = 'mixed', lang = 'uz', avoid = [] }) {
  const uz = lang === 'uz' ? ' Use the standard Uzbek Latin alphabet (oʻ, gʻ, sh, ch).' : ''
  const parts = []
  if (source) parts.push(`<document name="${String(sourceName || 'document').replace(/"/g, "'")}">\n${source}\n</document>`)
  parts.push(
    [
      source ? 'Write a test on the document above.' : `Write a test on this topic: ${topic}`,
      source && topic ? `Focus of the test (the teacher's words): ${topic}` : '',
      subject ? `Academic subject (fan): ${subject}` : '',
      `Number of questions: exactly ${count}.`,
      `Options per question: exactly ${options}.`,
      LEVEL_RULES[level] ?? LEVEL_RULES.mixed,
      avoid.length ? `These questions are already in the test — write only NEW ones, on other parts of the material:\n${avoid.map((q) => `- ${q}`).join('\n')}` : '',
      `Test language: ${LANG_NAMES[lang] ?? 'English'}.${uz}`,
      'Answer with the JSON lines only.',
    ]
      .filter(Boolean)
      .join('\n'),
  )
  return parts.join('\n\n')
}

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
// a letter the model put in front of an option anyway: "A) …", "b. …", "(C) …"
const unletter = (s) => s.replace(/^\(?[A-Ea-eА-Да-д]\s*[).:]\s+/, '')
const REFERS = /^(all|none|both|barcha|hamma|hech (biri|qaysi)|yuqoridagi|все|ни один|оба|a va b|a и b|a and b)\b/i

/**
 * One question from the model, checked; null when it can't be used. The options come back shuffled
 * (with the key following the right one). `options`: how many options the test has.
 */
export function cleanQuestion(json, options, rand = randomInt) {
  if (!json || typeof json !== 'object' || json.end) return null
  const q = str(json.q, 1200)
  if (q.length < 3) return null
  const o = (Array.isArray(json.o) ? json.o : []).map((x) => unletter(str(String(x ?? ''), 400)))
  const a = Number(json.a)
  if (o.length !== options || !Number.isInteger(a) || a < 0 || a >= o.length) return null
  if (o.some((x) => !x || REFERS.test(x))) return null
  if (new Set(o.map((x) => x.toLowerCase())).size !== o.length) return null
  // Fisher–Yates, the key moves with its option
  const order = o.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const d = ['easy', 'medium', 'hard'].includes(json.d) ? json.d : 'medium'
  return { q, o: order.map((i) => o[i]), a: order.indexOf(a), e: str(json.e, 600), d }
}

/** The closing line: { title, subject }, or null. */
export const cleanEnd = (json) => (json?.end ? { title: str(json.title, 160), subject: str(json.subject, 160) } : null)
