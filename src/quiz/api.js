// «Test yaratiş» — the calls to /api/v1/quizzes (the AI writing goes through aiQuiz in src/coins.js).
import { api, apiUrl, peekSession } from '../api.js'
import { getLang } from '../i18n/index.js'

export const myQuizzes = () => api.get('/quizzes')
export const getQuiz = (id) => api.get(`/quizzes/${encodeURIComponent(id)}`)
export const createQuiz = (body) => api.post('/quizzes', body).then((r) => r.quiz)
export const updateQuiz = (id, patch) => api.patch(`/quizzes/${encodeURIComponent(id)}`, patch).then((r) => r.quiz)
export const deleteQuiz = (id) => api.del(`/quizzes/${encodeURIComponent(id)}`)
export const getAttempt = (id, aid) => api.get(`/quizzes/${encodeURIComponent(id)}/attempts/${encodeURIComponent(aid)}`).then((r) => r.attempt)
export const resetAttempt = (id, aid) => api.del(`/quizzes/${encodeURIComponent(id)}/attempts/${encodeURIComponent(aid)}`)

/** The public address students open. */
export const quizLink = (code) => `${window.location.origin}/t/${code}`
/** The same test through the Telegram bot: one tap opens it in the Mini App, already signed in. */
export const quizBotLink = (code) => `https://t.me/qalamaii_bot?start=t_${code}`

/* ───────── the student's page (/t/<code>) ───────── */
/** The test's cover; with the student's own run or result when they are signed in. */
export async function quizCover(code) {
  const me = await peekSession()
  if (me && !me.isGuest) return { me, cover: await api.get(`/quizzes/t/${encodeURIComponent(code)}`) }
  const res = await fetch(apiUrl(`/api/v1/quizzes/t/${encodeURIComponent(code)}`), { headers: { 'x-lang': getLang() } })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw Object.assign(new Error(body?.error?.message || 'error'), { status: res.status, code: body?.error?.code })
  return { me: null, cover: body }
}
export const startQuiz = (code, who) => api.post(`/quizzes/t/${encodeURIComponent(code)}/start`, who).then((r) => r.run)
export const saveAnswers = (code, answers, leaves) => api.put(`/quizzes/t/${encodeURIComponent(code)}/answers`, { answers, leaves })
export const finishQuiz = (code, answers, leaves) => api.post(`/quizzes/t/${encodeURIComponent(code)}/finish`, { answers, leaves }).then((r) => r.result)

/** Where to come back to after signing up / in (the sign-in pages send the browser to /#/). */
const BACK_KEY = 'qalam.returnTo'
export function rememberReturn(path) {
  try {
    localStorage.setItem(BACK_KEY, JSON.stringify({ path, at: Date.now() }))
  } catch {
    /* private mode: the student opens the link again */
  }
}
/** The page to go back to (once), when it was asked for within the last hour. */
export function takeReturn() {
  try {
    const v = JSON.parse(localStorage.getItem(BACK_KEY) || 'null')
    localStorage.removeItem(BACK_KEY)
    return v && Date.now() - v.at < 3_600_000 && /^\/t\/[a-z0-9]{6,12}$/.test(v.path) ? v.path : null
  } catch {
    return null
  }
}
