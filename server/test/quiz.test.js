// «Test yaratiş»: question checks (pure functions), the AI stream against a stand-in for the Anthropic
// API (nothing real is called or spent), the free first test, and a student's whole run.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { client, startServer } from './helpers.js'
import { cleanQuestion, quizPrompt } from '../src/modules/ai/quiz.js'
import { cleanAnswers, countCorrect, layoutFor, statsOf } from '../src/modules/quiz/service.js'
import { gradeOf, quizPrice, scoreOf } from '../../shared/quiz.js'

describe('question checks', () => {
  test('keeps a good question and moves the key with its option', () => {
    const picks = [0, 0, 0] // rand → always 0: a fixed shuffle
    const q = cleanQuestion({ q: ' Özbekiston  poytaxti? ', o: ['A) Samarqand', 'Toşkent', 'Buxoro', 'Xiva'], a: 1, e: 'Poytaxt', d: 'easy' }, 4, () => picks.shift() ?? 0)
    assert.equal(q.q, 'Özbekiston poytaxti?')
    assert.equal(q.o[q.a], 'Toşkent')
    assert.ok(q.o.includes('Samarqand'), 'the letter in front is dropped')
    assert.equal(q.d, 'easy')
  })

  test('drops questions that cannot be used', () => {
    for (const bad of [
      { q: 'S?', o: ['a', 'b', 'c', 'd'], a: 0 },
      { q: 'Savol?', o: ['a', 'b', 'c'], a: 0 }, // 3 options in a 4-option test
      { q: 'Savol?', o: ['a', 'b', 'c', 'd'], a: 4 },
      { q: 'Savol?', o: ['a', 'a', 'c', 'd'], a: 0 },
      { q: 'Savol?', o: ['a', 'b', 'c', 'Barcha javoblar'], a: 0 },
      { end: true },
    ]) assert.equal(cleanQuestion(bad, 4), null, JSON.stringify(bad))
  })

  test('the prompt carries the document, the count and the language', () => {
    const p = quizPrompt({ source: 'Matn', sourceName: 'Maʼruza', topic: 'Bob 2', count: 12, options: 5, level: 'hard', lang: 'ru' })
    assert.match(p, /<document name="Maʼruza">/)
    assert.match(p, /exactly 12/)
    assert.match(p, /exactly 5/)
    assert.match(p, /Russian/)
    assert.match(p, /mostly hard/)
  })

  test('price, grade and score follow the OTM scale', () => {
    assert.equal(quizPrice({ count: 20 }), 40)
    assert.equal(quizPrice({ count: 25, file: true }), 80)
    assert.deepEqual([gradeOf(86), gradeOf(85), gradeOf(71), gradeOf(70), gradeOf(55), gradeOf(54)], [5, 4, 4, 3, 3, 2])
    assert.deepEqual(scoreOf(7, 10, 30), { percent: 70, score: 21, grade: 3 })
  })

  test('layout, answers and stats', () => {
    const qs = [
      { id: 'a1', q: '1', o: ['x', 'y', 'z'], a: 0 },
      { id: 'b2', q: '2', o: ['x', 'y', 'z'], a: 2 },
    ]
    const lay = layoutFor(qs, true, () => 0)
    assert.equal(lay.length, 2)
    assert.deepEqual([...lay[0].o].sort(), [0, 1, 2])
    assert.deepEqual(cleanAnswers(qs, { a1: 0, b2: 9, zz: 1, x: 'a' }), { a1: 0 })
    assert.equal(countCorrect(qs, { a1: 0, b2: 2 }), 2)
    const s = statsOf({ questions: qs, maxScore: 100 }, [
      { answers: { a1: 0, b2: 2 }, correct: 2, total: 2, startedAt: new Date(0), finishedAt: new Date(60_000) },
      { answers: { a1: 1 }, correct: 0, total: 2, startedAt: new Date(0), finishedAt: new Date(120_000) },
      { answers: {}, startedAt: new Date(0), finishedAt: null },
    ])
    assert.deepEqual({ started: s.started, finished: s.finished, avg: s.avg, best: s.best, seconds: s.seconds }, { started: 3, finished: 2, avg: 50, best: 100, seconds: 90 })
    assert.deepEqual(s.grades, { 5: 1, 4: 0, 3: 0, 2: 1 })
    assert.deepEqual(s.items[0].picks, [1, 1, 0])
    assert.equal(s.items[0].rate, 50)
  })
})

/* ───────── the endpoints, with a stand-in for the Anthropic API ───────── */

let answer = ''
const asked = []
const fake = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    asked.push(JSON.parse(body))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-test-quiz', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    for (let i = 0; i < answer.length; i += 9) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: answer.slice(i, i + 9) } })
    ev('content_block_stop', { index: 0 })
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } })
    ev('message_stop', {})
    res.end()
  })
})

const questionLines = (n, from = 0) =>
  Array.from({ length: n }, (_, i) => JSON.stringify({ q: `Savol ${from + i + 1}?`, o: [`Tögri ${from + i}`, `Xato a${i}`, `Xato b${i}`, `Xato c${i}`], a: 0, e: 'Sabab', d: 'medium' }))

let srv
before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`, AI_QUIZ_MODEL: 'claude-test-quiz' })
  srv = await startServer()
})
after(async () => {
  await srv?.close()
  fake.close()
})

async function member(coins = 200, name = 'Öqituvçi') {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `u${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name } })
  if (coins) await srv.app.ctx.coins.credit(r.body.user.id, coins, { item: 'test', ref: `top-${r.body.user.id}` })
  return c
}
const balance = async (c) => (await c.req('GET', '/api/v1/coins')).body.balance

async function generate(c, json) {
  const res = await fetch(`${srv.base}/api/v1/quizzes/generate`, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(json),
  })
  const text = await res.text()
  return { status: res.status, events: res.ok ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [], body: res.ok ? null : JSON.parse(text) }
}

describe('POST /quizzes/generate', () => {
  test('the first test is free, the next one is charged; a short round is topped up', async () => {
    const c = await member()
    const before = await balance(c)
    assert.equal((await c.req('GET', '/api/v1/quizzes')).body.free, true)
    answer = [...questionLines(10), '{"end":true,"title":"Tarix testi","subject":"Tarix"}'].join('\n')
    const r = await generate(c, { ref: 'qz-test-0001', topic: 'Amir Temur davlatçiligi', count: 10, options: 4, lang: 'uz' })
    assert.equal(r.status, 200)
    assert.equal(r.events[0].type, 'start')
    assert.equal(r.events[0].free, true)
    assert.equal(r.events.filter((e) => e.type === 'question').length, 10)
    const done = r.events.find((e) => e.type === 'done')
    assert.equal(done.title, 'Tarix testi')
    assert.equal(await balance(c), before, 'free')
    assert.equal(asked.at(-1).model, 'claude-test-quiz')

    // the second: 12 asked, the stand-in writes 10 then 2 more in a second round
    let round = 0
    const lines = [questionLines(10), questionLines(2, 10)]
    const orig = fake.listeners('request')[0]
    fake.removeAllListeners('request')
    fake.on('request', (req, res) => {
      answer = lines[round++]?.join('\n') ?? ''
      orig(req, res)
    })
    const r2 = await generate(c, { ref: 'qz-test-0002', topic: 'Temuriylar', count: 12, options: 4, lang: 'uz' })
    fake.removeAllListeners('request')
    fake.on('request', orig)
    assert.equal(r2.events[0].free, false)
    assert.equal(r2.events.filter((e) => e.type === 'question').length, 12)
    assert.match(asked.at(-1).messages[0].content, /already in the test/)
    assert.equal(await balance(c), before - quizPrice({ count: 12 }))
    const list = (await c.req('GET', '/api/v1/quizzes')).body
    assert.equal(list.free, false)
    assert.equal(list.quizzes.length, 2)
  })

  test('too few questions: an error, the test is gone and the coins come back', async () => {
    const c = await member()
    answer = questionLines(10).join('\n')
    await generate(c, { ref: 'qz-test-0003', topic: 'Birinçi', count: 10, options: 4, lang: 'uz' }) // the free one
    const before = await balance(c)
    answer = questionLines(2).join('\n')
    const r = await generate(c, { ref: 'qz-test-0004', topic: 'Kimyo', count: 20, options: 4, lang: 'uz' })
    assert.equal(r.events.find((e) => e.type === 'error').code, 'AI_EMPTY')
    assert.equal(await balance(c), before)
    assert.equal((await c.req('GET', '/api/v1/quizzes')).body.quizzes.length, 1)
  })

  test('a failed free test leaves the free test for later', async () => {
    const c = await member(0)
    answer = ''
    const r = await generate(c, { ref: 'qz-test-0005', topic: 'Fizika', count: 10, options: 4, lang: 'uz' })
    assert.ok(r.events.find((e) => e.type === 'error'))
    assert.equal((await c.req('GET', '/api/v1/quizzes')).body.free, true)
  })

  test('no topic and no file; a short balance', async () => {
    const c = await member(0)
    assert.equal((await generate(c, { ref: 'qz-test-0006', topic: '', count: 10, options: 4, lang: 'uz' })).status, 400)
    // above the free size: charged straight away
    const r = await generate(c, { ref: 'qz-test-0007', topic: 'Fizika', count: 40, options: 4, lang: 'uz' })
    assert.equal(r.status, 402)
  })
})

describe('a student takes the test', () => {
  test('cover, start, answers, the clock, the result and the teacher\u2019s numbers', async () => {
    const teacher = await member()
    const questions = [
      { q: '2 + 2 = ?', o: ['3', '4', '5'], a: 1, e: 'Qöşiş' },
      { q: '3 × 3 = ?', o: ['9', '6', '12'], a: 0 },
      { q: '10 − 7 = ?', o: ['2', '4', '3'], a: 2 },
    ]
    const made = await teacher.req('POST', '/api/v1/quizzes', { json: { options: 3, title: 'Matematika', subject: 'Algebra', reveal: 'full', timeLimit: 30, questions } })
    assert.equal(made.status, 200)
    const { id, code } = made.body.quiz
    assert.equal(made.body.quiz.questions.length, 3)

    const student = await member(0, 'Ali')
    // a draft can't be started
    assert.equal((await student.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: 'Ali', lastName: 'Valiyev' } })).body.error.code, 'QUIZ_NOT_OPEN')
    await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { status: 'open' } })

    const cover = (await student.req('GET', `/api/v1/quizzes/t/${code}`)).body
    assert.deepEqual({ title: cover.title, count: cover.count, state: cover.state, teacher: cover.teacher, owner: cover.owner }, { title: 'Matematika', count: 3, state: 'open', teacher: 'Öqituvçi', owner: false })
    assert.equal(cover.preview, undefined, 'no key for a student')

    const started = await student.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: ' Ali ', lastName: 'Valiyev', group: '221-guruh' } })
    const run = started.body.run
    assert.equal(run.questions.length, 3)
    assert.ok(run.deadlineAt)
    assert.ok(!JSON.stringify(run).includes('"a":'), 'the key never reaches the student')
    const right = { [questions[0].q]: 1, [questions[1].q]: 0, [questions[2].q]: 1 } // the last one wrong
    const answers = Object.fromEntries(run.questions.map((q) => [q.id, right[q.q]]))

    const saved = await student.req('PUT', `/api/v1/quizzes/t/${code}/answers`, { json: { answers: { [run.questions[0].id]: answers[run.questions[0].id] }, leaves: 1 } })
    assert.equal(saved.body.saved, 1)
    // starting again resumes the same run
    const again = await student.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: 'Ali', lastName: 'Valiyev' } })
    assert.equal(again.body.run.id, run.id)
    assert.equal(Object.keys(again.body.run.answers).length, 1)

    // questions are locked once someone started
    assert.equal((await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { questions } })).body.error.code, 'QUIZ_LOCKED')

    const fin = (await student.req('POST', `/api/v1/quizzes/t/${code}/finish`, { json: { answers, leaves: 2 } })).body.result
    assert.deepEqual({ correct: fin.correct, total: fin.total, percent: fin.percent, grade: fin.grade }, { correct: 2, total: 3, percent: 67, grade: 3 })
    assert.equal(fin.review.length, 3)
    assert.equal((await student.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: 'Ali', lastName: 'Valiyev' } })).body.error.code, 'QUIZ_FINISHED')

    const d = (await teacher.req('GET', `/api/v1/quizzes/${id}`)).body
    assert.equal(d.attempts.length, 1)
    assert.deepEqual({ name: d.attempts[0].firstName, group: d.attempts[0].group, correct: d.attempts[0].correct, leaves: d.attempts[0].leaves }, { name: 'Ali', group: '221-guruh', correct: 2, leaves: 2 })
    assert.equal(d.stats.finished, 1)
    assert.equal(d.stats.avg, 67)
    // another teacher sees nothing
    const other = await member(0)
    assert.equal((await other.req('GET', `/api/v1/quizzes/${id}`)).status, 404)

    // reset: the student may start again; closed: nobody may
    await teacher.req('DELETE', `/api/v1/quizzes/${id}/attempts/${d.attempts[0].id}`)
    await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { status: 'closed' } })
    assert.equal((await student.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: 'Ali', lastName: 'Valiyev' } })).body.error.code, 'QUIZ_CLOSED')
  })

  test('time runs out: the run is finished with what was saved', async () => {
    const teacher = await member()
    const made = await teacher.req('POST', '/api/v1/quizzes', { json: { options: 3, timeLimit: 1, questions: [{ q: 'Bir?', o: ['a', 'b', 'c'], a: 0 }] } })
    const { id, code } = made.body.quiz
    await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { status: 'open' } })
    const student = await member(0)
    const run = (await student.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: 'Vali', lastName: 'Aliyev' } })).body.run
    await student.req('PUT', `/api/v1/quizzes/t/${code}/answers`, { json: { answers: { [run.questions[0].id]: 0 } } })
    // the clock moves two minutes on
    const { quizAttempts } = (await import('../src/db/index.js')).schema
    const { eq } = await import('drizzle-orm')
    await srv.app.ctx.db.update(quizAttempts).set({ deadlineAt: new Date(Date.now() - 120_000) }).where(eq(quizAttempts.id, run.id))
    const cover = (await student.req('GET', `/api/v1/quizzes/t/${code}`)).body
    assert.ok(cover.result, 'finished on its own')
    assert.equal(cover.result.correct, 1)
    // a late hand-in changes nothing
    const late = (await student.req('POST', `/api/v1/quizzes/t/${code}/finish`, { json: { answers: { [run.questions[0].id]: 2 } } })).body.result
    assert.equal(late.correct, 1)
  })
})

describe('a test typed by hand', () => {
  test('2 to 6 options a question, its own letters, a bank that gives each student a part', async () => {
    const teacher = await member(0)
    const before = await balance(teacher)
    const questions = [
      { q: 'Yer Quyoş atrofida aylanadimi?', o: ['Ha', 'Yöq'], a: 0 },
      { q: 'Qaysi biri tub son?', o: ['4', '6', '8', '9', '10', '7'], a: 5, e: '7 faqat 1 va özi-ga bölinadi', d: 'hard' },
      { q: '5 · 5 = ?', o: ['25', '10', '55'], a: 0 },
      { q: 'H2O — bu?', o: ['Tuz', 'Suv', 'Kislota', 'Gaz'], a: 1 },
    ]
    const made = await teacher.req('POST', '/api/v1/quizzes', { json: { options: 4, letters: 'cyrillic', title: 'Aralaş', questions } })
    assert.equal(made.status, 200, JSON.stringify(made.body))
    const { id, code, letters } = made.body.quiz
    assert.equal(letters, 'cyrillic')
    assert.deepEqual(made.body.quiz.questions.map((q) => q.o.length), [2, 6, 3, 4])
    assert.equal(await balance(teacher), before, 'no coins for a hand-made test')

    // broken questions are refused with their number; a copied id gets its own
    const bad = await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { questions: [...questions, { q: 'Bitta variant', o: ['x'], a: 0 }] } })
    assert.equal(bad.status, 400)
    const seven = await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { questions: [{ q: 'Köp', o: ['1', '2', '3', '4', '5', '6', '7'], a: 0 }] } })
    assert.equal(seven.status, 400)
    const twin = made.body.quiz.questions[0]
    const copied = await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { questions: [...made.body.quiz.questions, { ...twin, q: 'Nusxa' }] } })
    assert.equal(new Set(copied.body.quiz.questions.map((q) => q.id)).size, 5)
    await teacher.req('PATCH', `/api/v1/quizzes/${id}`, { json: { questions: made.body.quiz.questions, pick: 2, status: 'open' } })

    const cover = (await teacher.req('GET', `/api/v1/quizzes/t/${code}`)).body
    assert.deepEqual({ count: cover.count, options: cover.options, letters: cover.letters }, { count: 2, options: 6, letters: 'cyrillic' })
    assert.equal(cover.preview.pick, 2)

    const keyOf = new Map(made.body.quiz.questions.map((q) => [q.q, q.a]))
    for (const name of ['Ali', 'Vali', 'Sami']) {
      const s = await member(0, name)
      const run = (await s.req('POST', `/api/v1/quizzes/t/${code}/start`, { json: { firstName: name, lastName: 'Karimov' } })).body.run
      assert.equal(run.questions.length, 2, 'a part of the bank')
      // an answer to a question not in this run is ignored
      const other = made.body.quiz.questions.find((q) => !run.questions.some((r) => r.id === q.id))
      const answers = Object.fromEntries(run.questions.map((q) => [q.id, keyOf.get(q.q)]))
      const fin = (await s.req('POST', `/api/v1/quizzes/t/${code}/finish`, { json: { answers: { ...answers, [other.id]: 0 } } })).body.result
      assert.deepEqual({ correct: fin.correct, total: fin.total, letters: fin.letters }, { correct: 2, total: 2, letters: 'cyrillic' })
    }
    const d = (await teacher.req('GET', `/api/v1/quizzes/${id}`)).body
    assert.equal(d.stats.avg, 100)
    assert.ok(d.attempts.every((a) => a.total === 2))
    // each question's rate counts only those who had it
    const seen = d.stats.items.reduce((n, x) => n + x.seen, 0)
    assert.equal(seen, 6)
    assert.ok(d.stats.items.every((x) => x.rate == null || x.rate === 100))
  })
})

describe('a ready test from text', async () => {
  const { parseQuizText } = await import('../../shared/quizImport.js')

  test('numbered questions, marks before and after, options on one line, an explanation', () => {
    const { questions } = parseQuizText(`1. Poytaxt?\nA) Samarqand\n*B) Toşkent\nC) Buxoro\n\n2) 2+2?\nA) 3  B) 4 (+)  C) 5\nIzoh: arifmetika\n3. Suv\nformulasi?\na. H2O\nb. CO2`)
    assert.deepEqual(questions.map((q) => [q.q, q.o.length, q.a]), [['Poytaxt?', 4 - 1, 1], ['2+2?', 3, 1], ['Suv formulasi?', 2, -1]])
    assert.equal(questions[1].e, 'arifmetika')
  })

  test('an answer key, Cyrillic letters and the HEMIS format', () => {
    const keyed = parseQuizText(`1. Bir\nА) x\nБ) y\nВ) z\n2. Ikki\nA) p\nB) q\n\nJavoblar: 1-В, 2-B`).questions
    assert.deepEqual(keyed.map((q) => q.a), [2, 1])
    const hemis = parseQuizText(`++++\nEng katta sayyora?\n====\nMars\n====\n#Yupiter\n====\nYer\n++++\nQuyoş?\n====\n#Yulduz\n====\nSayyora\n++++`)
    assert.equal(hemis.format, 'hemis')
    assert.deepEqual(hemis.questions.map((q) => [q.q, q.o, q.a]), [['Eng katta sayyora?', ['Mars', 'Yupiter', 'Yer'], 1], ['Quyoş?', ['Yulduz', 'Sayyora'], 0]])
  })
})
