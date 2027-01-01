// «Test yaratiş» — the rules the server and the browser share: limits, the price and the OTM grade.
import { COIN_COSTS } from './coins.js'

/** Questions in one test. */
export const QUIZ_COUNT = { min: 5, max: 100, default: 20 }
/** Quick picks for the number of questions. */
export const QUIZ_STEPS = [10, 15, 20, 25, 30, 40, 50]
/** Answer options per question the AI writes: A–C, A–D or A–E. */
export const QUIZ_OPTIONS = [3, 4, 5]
/** A question typed by the teacher: from 2 (A–B) to 6 (A–F) options, each question its own. */
export const QUIZ_OPT_MIN = 2
export const QUIZ_OPT_MAX = 6
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
/** How the options are lettered for the students (the teacher picks one per test). */
export const LETTER_STYLES = {
  latin: LETTERS,
  cyrillic: ['А', 'Б', 'В', 'Г', 'Д', 'Е'], // i18n-ignore (letters)
  lower: ['a', 'b', 'c', 'd', 'e', 'f'],
  number: ['1', '2', '3', '4', '5', '6'],
}
export const letterOf = (style, k) => (LETTER_STYLES[style] ?? LETTERS)[k] ?? String(k + 1)
/** Questions a teacher may keep in one test (a question bank; students get `pick` of them). */
export const QUIZ_MANUAL_MAX = 500
export const QUESTION_MAX = 1200
export const OPTION_MAX = 400

/**
 * What is wrong with a typed question, or null: 'text' (no question), 'options' (fewer than two),
 * 'empty' (an option left blank), 'answer' (no right answer marked), 'dup' (two options the same).
 */
export function questionProblem(q) {
  if (!String(q?.q ?? '').trim()) return 'text'
  const o = (q.o ?? []).map((x) => String(x ?? '').trim())
  if (o.length < QUIZ_OPT_MIN) return 'options'
  if (o.some((x) => !x)) return 'empty'
  if (!Number.isInteger(q.a) || q.a < 0 || q.a >= o.length) return 'answer'
  if (new Set(o.map((x) => x.toLowerCase().replace(/\s+/g, ' '))).size < o.length) return 'dup'
  return null
}
export const QUIZ_LEVELS = ['easy', 'medium', 'hard', 'mixed']
/** What a student sees at the end. */
export const QUIZ_REVEAL = ['none', 'score', 'full']
/** Minutes; 0 = no limit. */
export const QUIZ_TIMES = [0, 10, 15, 20, 30, 40, 45, 60, 80, 90, 120]
export const QUIZ_TIME_MAX = 300
export const QUIZ_MAX_SCORES = [5, 10, 20, 30, 50, 100]
/** The account's first AI test is free up to this many questions. */
export const QUIZ_FREE_MAX = 30
/** Characters of a file's text sent to the AI (≈ 30k tokens). */
export const QUIZ_SOURCE_MAX = 90_000
export const QUIZ_TOPIC_MAX = 500
/** A test's public address code: qalamai.uz/t/<code>. */
export const QUIZ_CODE_RE = /^[a-z0-9]{6,12}$/

/** Coins for an AI test of `count` questions (from a file: + the file's price). */
export function quizPrice({ count, file = false }) {
  const n = Math.max(QUIZ_COUNT.min, Math.min(QUIZ_COUNT.max, Math.floor(Number(count) || 0)))
  return COIN_COSTS.test.cost * Math.ceil(n / 10) + (file ? COIN_COSTS['test-fayl'].cost : 0)
}

/**
 * The grade of the 5-point scale used in Uzbekistan's universities (OTM reyting nizomi):
 * 86–100 % → 5 (aʼlo), 71–85 → 4 (yaxşi), 55–70 → 3 (qoniqarli), below 55 → 2 (qoniqarsiz).
 */
export function gradeOf(percent) {
  const p = Number(percent) || 0
  return p >= 86 ? 5 : p >= 71 ? 4 : p >= 55 ? 3 : 2
}

/** Percent (whole) and points out of `maxScore` (one decimal) for `correct` of `total`. */
export function scoreOf(correct, total, maxScore = 100) {
  if (!total) return { percent: 0, score: 0, grade: 2 }
  const percent = Math.round((correct / total) * 100)
  const score = Math.round((correct / total) * maxScore * 10) / 10
  return { percent, score, grade: gradeOf((correct / total) * 100) }
}
