// «Test yaratiş» → a ready test pasted as text (or read from a Word/PDF file) becomes questions.
// Understood, mixed freely:
//   • HEMIS / OTM test banks: questions between «++++» lines, parts split by «====», the right one with «#»
//   • numbered questions with lettered options: «1. Savol?  A) …  B) …» (A–F, А–Е, a–f; «)», «.», «-», «:»)
//     several options on one line too: «A) 5  B) 6  C) 7»
//   • the right option marked «*», «+», «#», «✓», «✅» before it, or «*», «(+)», «(tögri)», «✓» after it
//   • or an answer key anywhere: «Javoblar: 1-A, 2-C, 3B …» (Kalit / Ответы / Answers / Keys)
//   • an explanation line: «Izoh: …» / «Tuşuntiriş: …» / «Пояснение: …» / «Explanation: …»
// Returns { questions: [{ q, o, a, e, d }], skipped }: `a` is -1 when no right answer was found.
import { OPTION_MAX, QUESTION_MAX, QUIZ_OPT_MAX } from './quiz.js'

const CYR = 'АБВГДЕ' // i18n-ignore (letters)
const LAT = 'ABCDEF'
const letterIndex = (ch) => {
  const u = ch.toUpperCase()
  const i = LAT.indexOf(u)
  return i >= 0 ? i : CYR.indexOf(u)
}

const OPT_RE = /^\s*([*+#✓✅]\s*)?([A-Fa-fА-Еа-е])\s*[).:\-–]\s*(.*)$/u
const INLINE_OPT_RE = /(?:^|\s)([*+#✓✅]\s*)?([A-FА-Е])\s*\)\s*/gu
const Q_RE = /^\s*(?:(?:savol|вопрос|question|sual)\s*)?(\d{1,4})\s*[.)\-–:]\s*(.+)$/iu
const KEY_HEAD_RE = /^\s*(?:javoblar|javob kaliti|kalit|tögri javoblar|to['‘ʻ’]g['‘ʻ’]ri javoblar|ответы|ключ|answers?|answer key|keys?)\s*[:\-–]?\s*(.*)$/iu
const KEY_PAIR_RE = /(\d{1,4})\s*[-–.:)=]?\s*([A-Fa-fА-Еа-е])(?![A-Za-zА-Яа-я])/gu
const EXPLAIN_RE = /^\s*(?:izoh|tuşuntiriş|tushuntirish|изоҳ|пояснение|объяснение|explanation|note)\s*[:\-–]\s*(.+)$/iu
const MARK_BEFORE_RE = /^\s*[*+#✓✅]\s*/u
const MARK_AFTER_RE = /\s*(?:\(\s*(?:\+|tögri|to['‘ʻ’]g['‘ʻ’]ri|верно|правильно|correct)\s*\)|\*|✓|✅|\+\+?)\s*$/iu

const clip = (s, max) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** One option's text and whether it was marked right. */
function option(raw) {
  let text = raw
  let right = false
  if (MARK_BEFORE_RE.test(text)) {
    right = true
    text = text.replace(MARK_BEFORE_RE, '')
  }
  if (MARK_AFTER_RE.test(text)) {
    right = true
    text = text.replace(MARK_AFTER_RE, '')
  }
  return { text: clip(text, OPTION_MAX), right }
}

function finish(list, q) {
  if (!q) return
  const text = clip(q.lines.join(' '), QUESTION_MAX)
  const opts = q.opts.filter((o) => o.text).slice(0, QUIZ_OPT_MAX)
  if (!text && !opts.length) return
  const a = opts.findIndex((o) => o.right)
  list.push({ n: q.n, q: text, o: opts.map((o) => o.text), a, e: clip(q.e ?? '', 600), d: 'medium' })
}

/** HEMIS blocks: «++++» between questions, «====» between the question and its options, «#» on the right one. */
function parseHemis(text) {
  const list = []
  for (const block of text.split(/^\s*\+{4,}\s*$/mu)) {
    if (!block.trim()) continue
    const parts = block.split(/^\s*={4,}\s*$/mu).map((p) => p.trim()).filter(Boolean)
    if (parts.length < 2) continue
    const [head, ...rest] = parts
    const opts = rest.map((p) => {
      const right = /^#/.test(p)
      return { text: clip(p.replace(/^#\s*/, '').replace(/^[A-FА-Е]\s*[).]\s*/u, ''), OPTION_MAX), right }
    })
    finish(list, { lines: [head.replace(/^\s*\d{1,4}\s*[.)]\s*/, '')], opts })
  }
  return list
}

/** An answer key's pairs (question number → option index), taken out of the text. */
function takeKey(lines) {
  const key = new Map()
  const rest = []
  let inKey = false
  for (const line of lines) {
    const head = KEY_HEAD_RE.exec(line)
    if (head) {
      inKey = true
      for (const m of head[1].matchAll(KEY_PAIR_RE)) key.set(Number(m[1]), letterIndex(m[2]))
      continue
    }
    if (inKey) {
      const pairs = [...line.matchAll(KEY_PAIR_RE)]
      // a key line holds only pairs (and separators)
      if (pairs.length && !line.replace(KEY_PAIR_RE, '').replace(/[\s,;|]/g, '')) {
        for (const m of pairs) key.set(Number(m[1]), letterIndex(m[2]))
        continue
      }
      if (!line.trim()) continue
      inKey = false
    }
    rest.push(line)
  }
  return { key, rest }
}

/** Options written on one line: «A) 5  B) 6  C) 7». */
function splitInline(line) {
  const hits = [...line.matchAll(INLINE_OPT_RE)]
  if (hits.length < 2 || letterIndex(hits[0][2]) !== 0) return null
  // letters in order A, B, C…: otherwise it is ordinary text
  if (hits.some((m, i) => letterIndex(m[2]) !== i)) return null
  const lead = line.slice(0, hits[0].index).trim()
  const out = hits.map((m, i) => {
    const start = m.index + m[0].length
    const end = i + 1 < hits.length ? hits[i + 1].index : line.length
    return option(`${m[1] ?? ''}${line.slice(start, end)}`)
  })
  return { lead, opts: out }
}

function parseLines(text) {
  const { key, rest } = takeKey(text.split(/\r?\n/))
  const list = []
  let q = null
  let count = 0
  for (const raw of rest) {
    const line = raw.replace(/\u00a0/g, ' ')
    if (!line.trim()) continue
    const ex = EXPLAIN_RE.exec(line)
    if (ex && q) {
      q.e = ex[1]
      continue
    }
    const inline = splitInline(line)
    if (inline) {
      if (inline.lead) {
        // «3. Savol? A) … B) …» — a new question with its options
        finish(list, q)
        const m = Q_RE.exec(inline.lead)
        q = { n: m ? Number(m[1]) : ++count, lines: [m ? m[2] : inline.lead], opts: [] }
        if (m) count = Number(m[1])
      } else if (!q) q = { n: ++count, lines: [], opts: [] }
      q.opts.push(...inline.opts)
      continue
    }
    const o = OPT_RE.exec(line)
    // an option: the next letter of the current question (A first)
    if (o && q && letterIndex(o[2]) === q.opts.length) {
      q.opts.push(option(`${o[1] ?? ''}${o[3]}`))
      continue
    }
    const m = Q_RE.exec(line)
    if (m || !q || q.opts.length) {
      finish(list, q)
      q = m ? { n: Number(m[1]), lines: [m[2]], opts: [] } : { n: count + 1, lines: [line], opts: [] }
      count = q.n
      continue
    }
    // the question goes on over several lines
    q.lines.push(line)
  }
  finish(list, q)
  // the answer key fills the questions that were not marked
  list.forEach((x, i) => {
    const k = key.get(x.n) ?? (key.size && !list.some((y) => key.has(y.n)) ? key.get(i + 1) : undefined)
    if (x.a < 0 && Number.isInteger(k) && k >= 0 && k < x.o.length) x.a = k
  })
  return list
}

/** The questions found in `text`; `skipped` = blocks that had no options. */
export function parseQuizText(text) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n')
  const hemis = /^\s*\+{4,}\s*$/mu.test(src) && /^\s*={4,}\s*$/mu.test(src)
  const found = hemis ? parseHemis(src) : parseLines(src)
  const questions = found.filter((x) => x.o.length >= 2).map(({ n, ...x }) => x)
  return { questions, skipped: found.length - questions.length, format: hemis ? 'hemis' : 'text' }
}
