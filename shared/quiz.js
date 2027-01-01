// «Test yaratiş» — the rules the server and the browser share: limits, the price and the OTM grade.
import { COIN_COSTS } from './coins.js'

/** Questions in one test. */
export const QUIZ_COUNT = { min: 5, max: 100, default: 20 }
/** Quick picks for the number of questions. */
export const QUIZ_STEPS = [10, 15, 20, 25, 30, 40, 50]
/** Answer options per question: A–C, A–D or A–E. */
export const QUIZ_OPTIONS = [3, 4, 5]
export const LETTERS = ['A', 'B', 'C', 'D', 'E']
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
