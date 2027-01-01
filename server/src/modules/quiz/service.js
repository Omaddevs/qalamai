// «Test yaratiş» — tests, students' runs through them and the teacher's statistics.
// The answer key stays here: a student gets the questions in their own shuffled order with option
// ids, answers are saved as they are picked, and the score is counted on the server at the end
// (or when the time runs out, with what was saved by then).
import { randomInt } from 'node:crypto'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { AppError, notFound } from '../../lib/errors.js'
import { newId } from '../../lib/ids.js'
import { LETTER_STYLES, OPTION_MAX, QUESTION_MAX, QUIZ_OPT_MAX, QUIZ_OPT_MIN, scoreOf } from '../../../../shared/quiz.js'

const { quizzes, quizAttempts, users } = schema

/** Seconds of network delay forgiven after a deadline. */
const GRACE_MS = 45_000
/** A test still "generating" after this long was cut off (server restart): it counts as failed. */
const STALE_MS = 20 * 60_000
// no 0/o, 1/l/i: the code is read aloud and typed from a board
const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789'

export const newCode = (n = 7) => Array.from({ length: n }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join('')
const qid = () => newId('q', 8).slice(2)
const isUnique = (err) => String(err.code ?? err.cause?.code) === '23505' || /unique/i.test(err.message)

export const closedError = () => new AppError(403, 'QUIZ_CLOSED', 'Bu test yopilgan — öqituvçingizga murojaat qiling')
const notOpenError = () => new AppError(403, 'QUIZ_NOT_OPEN', 'Test hali eʼlon qilinmagan')
const finishedError = () => new AppError(409, 'QUIZ_FINISHED', 'Siz bu testni allaqaçon topşirgansiz')

/** A question as the teacher stores it: its text, 2–6 options of its own, the right one. */
export function normQuestion(q) {
  const o = (q.o ?? []).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, OPTION_MAX))
  const a = Number(q.a)
  const text = String(q.q ?? '').trim().slice(0, QUESTION_MAX)
  if (!text || o.length < QUIZ_OPT_MIN || o.length > QUIZ_OPT_MAX || o.some((x) => !x) || !Number.isInteger(a) || a < 0 || a >= o.length) return null
  const d = ['easy', 'medium', 'hard'].includes(q.d) ? q.d : 'medium'
  return { id: typeof q.id === 'string' && /^[A-Za-z0-9]{4,16}$/.test(q.id) ? q.id : qid(), q: text, o, a, e: String(q.e ?? '').trim().slice(0, 600), d }
}

/** The questions a run holds: its layout's, in the test's own order (a bank gives each student a part). */
const runQuestions = (quiz, a) => {
  const ids = new Set((a?.layout ?? []).map((l) => l.q))
  return ids.size ? quiz.questions.filter((q) => ids.has(q.id)) : quiz.questions
}
/** How many questions a new run gets. */
export const runSize = (quiz) => (quiz.pick > 0 && quiz.pick < quiz.questions.length ? quiz.pick : quiz.questions.length)

/** A new student's order: questions (when the test shuffles) and, in each, the options. */
export function layoutFor(questions, shuffle, rand = randomInt, pick = 0) {
  const mix = (arr) => {
    const out = [...arr]
    for (let i = out.length - 1; i > 0; i--) {
      const j = rand(i + 1)
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  // a bank: a random part of it, kept in the test's order unless the test shuffles
  let list = questions
  if (pick > 0 && pick < questions.length) {
    const chosen = new Set(mix(questions.map((q) => q.id)).slice(0, pick))
    list = questions.filter((q) => chosen.has(q.id))
  }
  list = shuffle ? mix(list) : list
  return list.map((q) => ({ q: q.id, o: shuffle ? mix(q.o.map((_, i) => i)) : q.o.map((_, i) => i) }))
}

/** Right answers among `answers` ({ question id: option index }). */
export const countCorrect = (questions, answers = {}) => questions.reduce((n, q) => n + (answers[q.id] === q.a ? 1 : 0), 0)

/** The answers a student may send: only questions of the test, only existing options. */
export function cleanAnswers(questions, raw = {}) {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const out = {}
  for (const [id, v] of Object.entries(raw ?? {})) {
    const q = byId.get(id)
    if (q && Number.isInteger(v) && v >= 0 && v < q.o.length) out[id] = v
  }
  return out
}

const secs = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000)) : null)

/** A run as the teacher's table shows it. */
export function attemptRow(a, quiz) {
  const done = Boolean(a.finishedAt)
  const total = a.total ?? (a.layout?.length || quiz.questions.length)
  const s = done ? scoreOf(a.correct ?? 0, total, quiz.maxScore) : null
  return {
    id: a.id,
    firstName: a.firstName,
    lastName: a.lastName,
    group: a.groupName,
    status: done ? 'done' : 'active',
    correct: done ? a.correct : null,
    answered: Object.keys(a.answers ?? {}).length,
    total,
    percent: s?.percent ?? null,
    score: s?.score ?? null,
    grade: s?.grade ?? null,
    leaves: a.leaves,
    startedAt: a.startedAt,
    finishedAt: a.finishedAt,
    seconds: done ? secs(a.startedAt, a.finishedAt) : null,
  }
}

/** The teacher's numbers: averages, the grade spread and how each question went (item analysis). */
export function statsOf(quiz, attempts) {
  const done = attempts.filter((a) => a.finishedAt)
  const pct = done.map((a) => scoreOf(a.correct ?? 0, a.total ?? quiz.questions.length, quiz.maxScore).percent).sort((x, y) => x - y)
  // in a bank not everyone got every question: each one's rate is among those who had it
  const had = (a, id) => !a.layout?.length || a.layout.some((l) => l.q === id)
  const avg = pct.length ? Math.round(pct.reduce((s, x) => s + x, 0) / pct.length) : null
  const median = pct.length ? (pct.length % 2 ? pct[(pct.length - 1) / 2] : Math.round((pct[pct.length / 2 - 1] + pct[pct.length / 2]) / 2)) : null
  const grades = { 5: 0, 4: 0, 3: 0, 2: 0 }
  for (const a of done) grades[scoreOf(a.correct ?? 0, a.total ?? quiz.questions.length).grade]++
  const times = done.map((a) => secs(a.startedAt, a.finishedAt)).filter((x) => x != null)
  const items = quiz.questions.map((q) => {
    const picks = q.o.map(() => 0)
    let answered = 0
    let seen = 0
    for (const a of done) {
      if (!had(a, q.id)) continue
      seen++
      const v = a.answers?.[q.id]
      if (Number.isInteger(v) && v < picks.length) {
        picks[v]++
        answered++
      }
    }
    const right = picks[q.a] ?? 0
    return { id: q.id, right, answered, seen, rate: seen ? Math.round((right / seen) * 100) : null, picks }
  })
  return {
    started: attempts.length,
    finished: done.length,
    active: attempts.length - done.length,
    avg,
    median,
    best: pct.length ? pct.at(-1) : null,
    worst: pct.length ? pct[0] : null,
    passed: pct.filter((x) => x >= 55).length,
    seconds: times.length ? Math.round(times.reduce((s, x) => s + x, 0) / times.length) : null,
    grades,
    items,
  }
}

/** The test as its owner sees it. */
export const quizOut = (q) => ({
  id: q.id,
  code: q.code,
  title: q.title,
  subject: q.subject,
  institution: q.institution,
  topic: q.topic,
  lang: q.lang,
  level: q.level,
  options: q.options,
  letters: q.letters ?? 'latin',
  pick: q.pick ?? 0,
  questions: q.questions,
  timeLimit: q.timeLimit,
  maxScore: q.maxScore,
  shuffle: q.shuffle,
  askGroup: q.askGroup,
  reveal: q.reveal,
  status: q.status === 'generating' && Date.now() - new Date(q.createdAt).getTime() > STALE_MS ? 'failed' : q.status,
  endsAt: q.endsAt,
  source: q.source,
  free: q.free,
  createdAt: q.createdAt,
  updatedAt: q.updatedAt,
})

export function createQuizService({ db }) {
  async function insertQuiz(values) {
    for (let i = 0; i < 6; i++) {
      try {
        const [row] = await db.insert(quizzes).values({ id: newId('qz'), code: newCode(i < 3 ? 7 : 9), ...values }).returning()
        return row
      } catch (err) {
        if (!isUnique(err)) throw err
        // the free index: this account already had its free test — the caller charges instead
        if (values.free) {
          const [had] = await db.select({ id: quizzes.id }).from(quizzes).where(and(eq(quizzes.userId, values.userId), eq(quizzes.free, true))).limit(1)
          if (had) throw new AppError(409, 'FREE_USED', 'Bepul test işlatilgan')
        }
        // a code taken by another test: try another
      }
    }
    throw new AppError(500, 'INTERNAL', 'Test manzilini yaratib bölmadi')
  }

  async function own(userId, id) {
    const [q] = await db.select().from(quizzes).where(and(eq(quizzes.id, id), eq(quizzes.userId, userId))).limit(1)
    if (!q) throw notFound('Test topilmadi')
    return q
  }

  async function byCode(code) {
    const [q] = await db.select().from(quizzes).where(eq(quizzes.code, code)).limit(1)
    if (!q || q.status === 'generating') throw notFound('Test topilmadi')
    return q
  }

  /** Finishes a run whose time ran out, with what was saved. Returns the current row. */
  async function settle(a, quiz) {
    if (a.finishedAt || !a.deadlineAt || Date.now() < new Date(a.deadlineAt).getTime() + GRACE_MS) return a
    const [row] = await db
      .update(quizAttempts)
      .set({ finishedAt: a.deadlineAt, correct: countCorrect(runQuestions(quiz, a), a.answers), total: runQuestions(quiz, a).length })
      .where(and(eq(quizAttempts.id, a.id), sql`${quizAttempts.finishedAt} is null`))
      .returning()
    return row ?? a
  }

  async function myAttempt(quiz, userId) {
    const [a] = await db.select().from(quizAttempts).where(and(eq(quizAttempts.quizId, quiz.id), eq(quizAttempts.userId, userId))).limit(1)
    return a ? settle(a, quiz) : null
  }

  /** What the student's screen needs for a run: their order, option ids, saved answers, the clock. */
  function runOut(a, quiz) {
    const byId = new Map(quiz.questions.map((q) => [q.id, q]))
    return {
      id: a.id,
      firstName: a.firstName,
      lastName: a.lastName,
      group: a.groupName,
      startedAt: a.startedAt,
      deadlineAt: a.deadlineAt,
      finishedAt: a.finishedAt,
      now: new Date(),
      leaves: a.leaves,
      answers: a.answers ?? {},
      questions: a.layout
        .map((l) => {
          const q = byId.get(l.q)
          return q ? { id: q.id, q: q.q, o: l.o.filter((k) => k < q.o.length).map((k) => ({ k, x: q.o[k] })) } : null
        })
        .filter(Boolean),
    }
  }

  /** The end screen, as much as the teacher lets the student see. */
  function resultOut(a, quiz) {
    const base = { finishedAt: a.finishedAt, reveal: quiz.reveal, letters: quiz.letters ?? 'latin', total: a.total ?? runQuestions(quiz, a).length }
    if (quiz.reveal === 'none') return base
    const s = scoreOf(a.correct ?? 0, base.total, quiz.maxScore)
    const out = { ...base, correct: a.correct ?? 0, maxScore: quiz.maxScore, ...s }
    if (quiz.reveal === 'full') {
      const order = new Map(a.layout.map((l, i) => [l.q, i]))
      out.review = [...runQuestions(quiz, a)]
        .sort((x, y) => (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0))
        .map((q) => {
          const shown = a.layout.find((l) => l.q === q.id)?.o ?? q.o.map((_, i) => i)
          return { id: q.id, q: q.q, o: shown.map((k) => ({ k, x: q.o[k] })), a: q.a, e: q.e, picked: a.answers?.[q.id] ?? null }
        })
    }
    return out
  }

  return {
    insertQuiz,

    async list(userId) {
      const rows = await db.select().from(quizzes).where(eq(quizzes.userId, userId)).orderBy(desc(quizzes.createdAt)).limit(200)
      if (!rows.length) return []
      const agg = await db
        .select({
          quizId: quizAttempts.quizId,
          started: sql`count(*)`.mapWith(Number),
          finished: sql`count(${quizAttempts.finishedAt})`.mapWith(Number),
          avg: sql`avg(case when ${quizAttempts.finishedAt} is not null and ${quizAttempts.total} > 0 then ${quizAttempts.correct} * 100.0 / ${quizAttempts.total} end)`.mapWith(Number),
        })
        .from(quizAttempts)
        .where(inArray(quizAttempts.quizId, rows.map((r) => r.id)))
        .groupBy(quizAttempts.quizId)
      const by = new Map(agg.map((x) => [x.quizId, x]))
      return rows
        .map((r) => {
          const { questions, ...rest } = quizOut(r)
          const x = by.get(r.id)
          return { ...rest, count: questions.length, started: x?.started ?? 0, finished: x?.finished ?? 0, avg: x?.avg ? Math.round(x.avg) : null }
        })
        .filter((r) => r.status !== 'failed')
    },

    /** The test with every run and the numbers. Runs whose time ran out are finished first. */
    async detail(userId, id) {
      const q = await own(userId, id)
      let runs = await db.select().from(quizAttempts).where(eq(quizAttempts.quizId, id)).orderBy(asc(quizAttempts.startedAt))
      runs = await Promise.all(runs.map((a) => settle(a, q)))
      return { quiz: quizOut(q), attempts: runs.map((a) => attemptRow(a, q)), stats: statsOf(q, runs) }
    },

    /** One student's answers, question by question (the teacher's view). */
    async attempt(userId, id, attemptId) {
      const q = await own(userId, id)
      const [a] = await db.select().from(quizAttempts).where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.quizId, id))).limit(1)
      if (!a) throw notFound('Natija topilmadi')
      const row = attemptRow(await settle(a, q), q)
      return { ...row, answers: a.answers ?? {}, order: a.layout.map((l) => l.q) }
    },

    /** The teacher lets a student take the test again: their run is removed. */
    async resetAttempt(userId, id, attemptId) {
      await own(userId, id)
      await db.delete(quizAttempts).where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.quizId, id)))
    },

    async update(userId, id, patch) {
      const q = await own(userId, id)
      if (q.status === 'generating') throw new AppError(409, 'QUIZ_BUSY', 'Test hali yozilmoqda')
      const set = { updatedAt: new Date() }
      for (const k of ['title', 'subject', 'institution', 'timeLimit', 'maxScore', 'shuffle', 'askGroup', 'reveal']) if (patch[k] !== undefined) set[k] = patch[k]
      if (patch.letters !== undefined && LETTER_STYLES[patch.letters]) set.letters = patch.letters
      if (patch.pick !== undefined) set.pick = Math.max(0, patch.pick | 0)
      if (patch.endsAt !== undefined) set.endsAt = patch.endsAt ? new Date(patch.endsAt) : null
      if (patch.status !== undefined) set.status = patch.status
      if (patch.questions !== undefined) {
        // once a student has started, the questions are fixed: their scores must stay comparable
        const [{ n }] = await db.select({ n: sql`count(*)`.mapWith(Number) }).from(quizAttempts).where(eq(quizAttempts.quizId, id))
        if (n > 0) throw new AppError(409, 'QUIZ_LOCKED', 'Öquvçilar testni boşlagan — savollarni endi özgartirib bölmaydi')
        const list = patch.questions.map((x) => normQuestion(x))
        const bad = list.findIndex((x) => !x)
        if (bad >= 0) throw new AppError(400, 'QUIZ_BAD_QUESTION', `${bad + 1}-savol: matn, kamida ikki variant va tögri javob bölişi kerak`)
        // an id twice (a copied question): the copy gets its own
        const ids = new Set()
        for (const x of list) {
          while (ids.has(x.id)) x.id = qid()
          ids.add(x.id)
        }
        set.questions = list
      }
      const qs = set.questions ?? q.questions
      if (set.status === 'open' && qs.length < 1) throw new AppError(400, 'QUIZ_EMPTY', 'Testda kamida bitta savol bölişi kerak')
      const [row] = await db.update(quizzes).set(set).where(eq(quizzes.id, id)).returning()
      return quizOut(row)
    },

    async remove(userId, id) {
      await own(userId, id)
      await db.delete(quizzes).where(eq(quizzes.id, id))
    },

    /* ───────── the student's side ───────── */

    /** The test's cover: what it is, whose, how long; with this student's own run when signed in. */
    async cover(code, user) {
      const q = await byCode(code)
      const [owner] = await db.select({ name: users.name }).from(users).where(eq(users.id, q.userId)).limit(1)
      const mine = user && !user.isGuest ? await myAttempt(q, user.id) : null
      const isOwner = Boolean(user && user.id === q.userId)
      const closed = q.status === 'closed' || (q.endsAt && new Date(q.endsAt) < new Date())
      return {
        code: q.code,
        title: q.title,
        subject: q.subject,
        institution: q.institution,
        teacher: owner?.name ?? '',
        count: runSize(q),
        options: Math.max(0, ...q.questions.map((x) => x.o.length)) || q.options,
        letters: q.letters ?? 'latin',
        timeLimit: q.timeLimit,
        maxScore: q.maxScore,
        askGroup: q.askGroup,
        lang: q.lang,
        state: q.status === 'draft' ? 'draft' : closed ? 'closed' : 'open',
        endsAt: q.endsAt,
        owner: isOwner,
        // the owner's preview runs in the browser: they get the test with its key
        preview: isOwner ? { id: q.id, questions: q.questions, reveal: q.reveal, shuffle: q.shuffle, pick: runSize(q) } : undefined,
        run: mine && !mine.finishedAt ? runOut(mine, q) : undefined,
        result: mine?.finishedAt ? resultOut(mine, q) : undefined,
      }
    },

    async start(code, user, { firstName, lastName, group = '' }) {
      const q = await byCode(code)
      const mine = await myAttempt(q, user.id)
      if (mine?.finishedAt) throw finishedError()
      if (mine) return { run: runOut(mine, q) }
      if (q.status === 'draft') throw notOpenError()
      if (q.status === 'closed' || (q.endsAt && new Date(q.endsAt) < new Date())) throw closedError()
      if (!q.questions.length) throw notOpenError()
      const now = new Date()
      const values = {
        id: newId('qa'),
        quizId: q.id,
        userId: user.id,
        firstName,
        lastName,
        groupName: q.askGroup ? group : '',
        layout: layoutFor(q.questions, q.shuffle, randomInt, runSize(q)),
        startedAt: now,
        deadlineAt: q.timeLimit ? new Date(now.getTime() + q.timeLimit * 60_000) : null,
      }
      try {
        const [row] = await db.insert(quizAttempts).values(values).returning()
        return { run: runOut(row, q) }
      } catch (err) {
        if (!isUnique(err)) throw err
        // two taps on «Boşlaş»: the other request made the run
        const again = await myAttempt(q, user.id)
        if (again?.finishedAt) throw finishedError()
        return { run: runOut(again, q) }
      }
    },

    /** Saves the answers picked so far (and how often the student left the page). */
    async save(code, user, { answers, leaves = 0 }) {
      const q = await byCode(code)
      const a = await myAttempt(q, user.id)
      if (!a) throw notFound('Test boşlanmagan')
      if (a.finishedAt) throw finishedError()
      // a few seconds after the deadline are still taken (the last answer was on its way)
      const [row] = await db
        .update(quizAttempts)
        .set({ answers: { ...(a.answers ?? {}), ...cleanAnswers(runQuestions(q, a), answers) }, leaves: Math.max(a.leaves, Math.min(999, leaves | 0)) })
        .where(and(eq(quizAttempts.id, a.id), sql`${quizAttempts.finishedAt} is null`))
        .returning()
      return { saved: Object.keys(row?.answers ?? {}).length, now: new Date() }
    },

    async finish(code, user, { answers, leaves = 0 }) {
      const q = await byCode(code)
      const a = await myAttempt(q, user.id)
      if (!a) throw notFound('Test boşlanmagan')
      if (a.finishedAt) return { result: resultOut(a, q) }
      const late = a.deadlineAt && Date.now() > new Date(a.deadlineAt).getTime() + GRACE_MS
      const mine = runQuestions(q, a)
      const all = late ? (a.answers ?? {}) : { ...(a.answers ?? {}), ...cleanAnswers(mine, answers) }
      const [row] = await db
        .update(quizAttempts)
        .set({
          answers: all,
          leaves: Math.max(a.leaves, Math.min(999, leaves | 0)),
          finishedAt: late ? a.deadlineAt : new Date(),
          correct: countCorrect(mine, all),
          total: mine.length,
        })
        .where(and(eq(quizAttempts.id, a.id), sql`${quizAttempts.finishedAt} is null`))
        .returning()
      const done = row ?? (await myAttempt(q, user.id))
      return { result: resultOut(done, q) }
    },
  }
}
