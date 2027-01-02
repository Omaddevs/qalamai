// /api/v1/quizzes — «Test yaratiş»
//  the teacher (signed in):
//   GET    /quizzes                      my tests (with how many took each) + whether the free test is left
//   POST   /quizzes/generate             AI writes a test (JSON Lines stream); the first one is free
//   POST   /quizzes                      a test typed by hand
//   GET    /quizzes/:id                  the test, every student's run, the statistics
//   PATCH  /quizzes/:id                  settings, questions (until someone starts), open / close
//   DELETE /quizzes/:id
//   GET    /quizzes/:id/attempts/:aid    one student's answers
//   DELETE /quizzes/:id/attempts/:aid    let that student take it again
//  the student (qalamai.uz/t/<code>):
//   GET    /quizzes/t/:code              the cover (anyone); the student's own run or result when signed in
//   POST   /quizzes/t/:code/start        name, surname (group) → their run
//   PUT    /quizzes/t/:code/answers      save the answers so far
//   POST   /quizzes/t/:code/finish       hand in → the result
import { PassThrough } from 'node:stream'
import { and, eq } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { AppError } from '../../lib/errors.js'
import { createAi } from '../ai/service.js'
import { DECK_LANGS } from '../ai/deck.js'
import { createQuizService } from './service.js'
import {
  LETTER_STYLES, OPTION_MAX, QUESTION_MAX, QUIZ_CODE_RE, QUIZ_COUNT, QUIZ_FREE_MAX, QUIZ_LEVELS, QUIZ_MANUAL_MAX, QUIZ_OPT_MAX, QUIZ_OPT_MIN, QUIZ_OPTIONS, QUIZ_REVEAL, QUIZ_SOURCE_MAX, QUIZ_TIME_MAX, QUIZ_TOPIC_MAX, quizPrice,
} from '../../../../shared/quiz.js'

const { quizzes } = schema
const REF = { type: 'string', minLength: 6, maxLength: 80, pattern: '^[A-Za-z0-9:_-]+$' }
const ID = { type: 'string', minLength: 4, maxLength: 40, pattern: '^[A-Za-z0-9_-]+$' }
const CODE = { type: 'string', pattern: QUIZ_CODE_RE.source }
const NAME = { type: 'string', minLength: 1, maxLength: 60 }
/** A full question bank (500 questions, long Cyrillic text) fits in one save. */
const BANK_BYTES = 8 * 1048576
const line = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

const QUESTION = {
  type: 'object',
  required: ['q', 'o', 'a'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', maxLength: 16 },
    q: { type: 'string', minLength: 1, maxLength: QUESTION_MAX },
    o: { type: 'array', minItems: QUIZ_OPT_MIN, maxItems: QUIZ_OPT_MAX, items: { type: 'string', maxLength: OPTION_MAX } },
    a: { type: 'integer', minimum: 0, maximum: QUIZ_OPT_MAX - 1 },
    e: { type: 'string', maxLength: 600 },
    d: { type: 'string', enum: ['easy', 'medium', 'hard'] },
  },
}
const SETTINGS = {
  title: { type: 'string', maxLength: 160 },
  subject: { type: 'string', maxLength: 160 },
  institution: { type: 'string', maxLength: 200 },
  timeLimit: { type: 'integer', minimum: 0, maximum: QUIZ_TIME_MAX },
  maxScore: { type: 'integer', minimum: 1, maximum: 1000 },
  shuffle: { type: 'boolean' },
  askGroup: { type: 'boolean' },
  reveal: { type: 'string', enum: QUIZ_REVEAL },
  endsAt: { type: ['string', 'null'], format: 'date-time' },
  letters: { type: 'string', enum: Object.keys(LETTER_STYLES) },
  pick: { type: 'integer', minimum: 0, maximum: QUIZ_MANUAL_MAX },
}
/** Answers a student sends: { question id: option index }. */
const ANSWERS = { type: 'object', maxProperties: QUIZ_MANUAL_MAX, additionalProperties: { type: 'integer', minimum: 0, maximum: QUIZ_OPT_MAX - 1 } }

/** @param {import('fastify').FastifyInstance} app */
export default async function quizRoutes(app) {
  const { db, config, coins } = app.ctx
  const quiz = createQuizService({ db })
  const ai = app.ctx.ai ?? (config.ai ? createAi(config.ai, { log: app.log, meter: app.ctx.aiMeter }) : null)

  const hasFree = async (userId) => {
    const [row] = await db.select({ id: quizzes.id }).from(quizzes).where(and(eq(quizzes.userId, userId), eq(quizzes.free, true))).limit(1)
    return !row
  }
  const clean = (b) => ({
    ...b,
    ...(b.title !== undefined ? { title: line(b.title, 160) } : {}),
    ...(b.subject !== undefined ? { subject: line(b.subject, 160) } : {}),
    ...(b.institution !== undefined ? { institution: line(b.institution, 200) } : {}),
  })

  /* ───────── the teacher ───────── */

  app.register(async (t) => {
    t.addHook('preHandler', app.authenticate)

    t.get('/', { schema: { tags: ['quiz'], summary: 'Mening testlarim' } }, async (req) => ({
      quizzes: await quiz.list(req.user.id),
      free: await hasFree(req.user.id),
      freeMax: QUIZ_FREE_MAX,
    }))

    t.post(
      '/generate',
      {
        bodyLimit: QUIZ_SOURCE_MAX * 4 + 65_536,
        config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
        schema: {
          tags: ['quiz'],
          summary: 'AI test yozadi (JSON Lines)', // i18n-ignore (API docs)
          body: {
            type: 'object',
            required: ['ref', 'count', 'options', 'lang'],
            additionalProperties: false,
            properties: {
              ref: REF,
              topic: { type: 'string', maxLength: QUIZ_TOPIC_MAX },
              source: { type: 'string', maxLength: QUIZ_SOURCE_MAX },
              sourceName: { type: 'string', maxLength: 200 },
              count: { type: 'integer', minimum: QUIZ_COUNT.min, maximum: QUIZ_COUNT.max },
              options: { type: 'integer', enum: QUIZ_OPTIONS },
              level: { type: 'string', enum: QUIZ_LEVELS },
              lang: { type: 'string', enum: DECK_LANGS },
              ...SETTINGS,
            },
          },
        },
      },
      async (req, reply) => {
        if (!ai) throw new AppError(503, 'AI_OFF', 'AI hozirça ulanmagan')
        const b = clean(req.body)
        const topic = line(b.topic, QUIZ_TOPIC_MAX)
        const source = String(b.source ?? '').trim()
        if (topic.length < 3 && source.length < 200) throw new AppError(400, 'QUIZ_NO_TOPIC', 'Mavzuni yozing yoki fayl tanlang')
        const file = source.length >= 200
        const user = req.user
        const settings = {
          title: b.title || '',
          subject: b.subject || '',
          institution: b.institution || '',
          timeLimit: b.timeLimit ?? 0,
          maxScore: b.maxScore ?? 100,
          shuffle: b.shuffle ?? true,
          askGroup: b.askGroup ?? true,
          reveal: b.reveal ?? 'score',
          endsAt: b.endsAt ? new Date(b.endsAt) : null,
        }
        const base = { userId: user.id, topic: topic || line(b.sourceName, 160), lang: b.lang, level: b.level ?? 'mixed', options: b.options, source: file ? 'file' : 'ai', status: 'generating', ...settings }

        // the first test (up to QUIZ_FREE_MAX questions) is free; the index makes it one per account
        let row = null
        let paid = null
        if (b.count <= QUIZ_FREE_MAX && !user.isGuest) {
          row = await quiz.insertQuiz({ ...base, free: true }).catch((err) => {
            if (err.code === 'FREE_USED') return null
            throw err
          })
        }
        if (!row) {
          const price = quizPrice({ count: b.count, file })
          paid = await coins.spend(user, 'test', { ref: b.ref, price, meta: { topic: base.topic.slice(0, 300), ai: true, count: b.count, file } })
          if (paid.repeated) throw new AppError(409, 'REF_USED', 'Bu tölov allaqaçon işlatilgan')
          row = await quiz.insertQuiz({ ...base, spendRef: b.ref })
        }

        const out = new PassThrough()
        const send = (event) => {
          if (!out.writableEnded) out.write(`${JSON.stringify(event)}\n`)
        }
        const abort = new AbortController()
        reply.raw.on('close', () => {
          if (!out.writableEnded) abort.abort()
        })
        const ping = setInterval(() => send({ type: 'ping' }), 15_000)

        ;(async () => {
          send({ type: 'start', id: row.id, free: row.free, balance: paid?.balance, cost: paid?.cost ?? 0 })
          try {
            const res = await ai.quiz(
              { topic, subject: settings.subject, source: file ? source.slice(0, QUIZ_SOURCE_MAX) : '', sourceName: line(b.sourceName, 200), count: b.count, options: b.options, level: base.level, lang: b.lang },
              { emit: send, signal: abort.signal },
            )
            send({ type: 'phase', phase: 'save' })
            const questions = res.questions.map((x, i) => ({ id: `q${i + 1}${Math.random().toString(36).slice(2, 6)}`, ...x }))
            const [saved] = await db
              .update(quizzes)
              .set({
                questions,
                status: 'draft',
                title: settings.title || res.title || topic || line(b.sourceName, 160),
                subject: settings.subject || res.subject,
                updatedAt: new Date(),
              })
              .where(eq(quizzes.id, row.id))
              .returning()
            send({ type: 'done', id: row.id, count: questions.length, title: saved?.title ?? '' })
          } catch (err) {
            if (abort.signal.aborted) req.log.info('ai quiz cancelled by the client')
            else req.log.error({ err }, 'ai quiz failed')
            await db.delete(quizzes).where(eq(quizzes.id, row.id)).catch(() => {})
            const back = paid ? await coins.refund(user, b.ref).catch(() => null) : null
            const own = err.code?.startsWith?.('AI_')
            send({
              type: 'error',
              code: own ? err.code : 'AI_FAILED',
              message: own ? err.message : paid ? 'AI javob bermadi — coin qaytarildi, birozdan keyin qayta urinib köring.' : 'AI javob bermadi — birozdan keyin qayta urinib köring.',
              balance: back?.balance,
            })
          } finally {
            clearInterval(ping)
            out.end()
          }
        })()

        reply.header('content-type', 'application/x-ndjson; charset=utf-8')
        reply.header('cache-control', 'no-store')
        reply.header('x-accel-buffering', 'no')
        return reply.send(out)
      },
    )

    t.post(
      '/',
      {
        bodyLimit: BANK_BYTES,
        schema: {
          tags: ['quiz'],
          summary: 'Qöldan test',
          body: {
            type: 'object',
            required: ['options'],
            additionalProperties: false,
            properties: {
              options: { type: 'integer', minimum: QUIZ_OPT_MIN, maximum: QUIZ_OPT_MAX },
              lang: { type: 'string', enum: DECK_LANGS },
              questions: { type: 'array', maxItems: QUIZ_MANUAL_MAX, items: QUESTION },
              ...SETTINGS,
            },
          },
        },
      },
      async (req) => {
        const b = clean(req.body)
        const row = await quiz.insertQuiz({
          userId: req.user.id,
          title: b.title || '',
          subject: b.subject || '',
          institution: b.institution || '',
          lang: b.lang ?? 'uz',
          options: b.options,
          timeLimit: b.timeLimit ?? 0,
          maxScore: b.maxScore ?? 100,
          shuffle: b.shuffle ?? true,
          askGroup: b.askGroup ?? true,
          reveal: b.reveal ?? 'score',
          endsAt: b.endsAt ? new Date(b.endsAt) : null,
          letters: b.letters ?? 'latin',
          pick: b.pick ?? 0,
          source: 'manual',
          status: 'draft',
        })
        const saved = b.questions?.length ? await quiz.update(req.user.id, row.id, { questions: b.questions }) : null
        return { quiz: saved ?? (await quiz.detail(req.user.id, row.id)).quiz }
      },
    )

    t.get('/:id', { schema: { tags: ['quiz'], params: { type: 'object', properties: { id: ID } } } }, async (req) => quiz.detail(req.user.id, req.params.id))

    t.patch(
      '/:id',
      {
        bodyLimit: BANK_BYTES,
        schema: {
          tags: ['quiz'],
          params: { type: 'object', properties: { id: ID } },
          body: {
            type: 'object',
            additionalProperties: false,
            properties: { ...SETTINGS, status: { type: 'string', enum: ['draft', 'open', 'closed'] }, questions: { type: 'array', maxItems: QUIZ_MANUAL_MAX, items: QUESTION } },
          },
        },
      },
      async (req) => ({ quiz: await quiz.update(req.user.id, req.params.id, clean(req.body)) }),
    )

    t.delete('/:id', { schema: { tags: ['quiz'], params: { type: 'object', properties: { id: ID } } } }, async (req) => {
      await quiz.remove(req.user.id, req.params.id)
      return { ok: true }
    })

    t.get('/:id/attempts/:aid', { schema: { tags: ['quiz'], params: { type: 'object', properties: { id: ID, aid: ID } } } }, async (req) => ({
      attempt: await quiz.attempt(req.user.id, req.params.id, req.params.aid),
    }))

    t.delete('/:id/attempts/:aid', { schema: { tags: ['quiz'], params: { type: 'object', properties: { id: ID, aid: ID } } } }, async (req) => {
      await quiz.resetAttempt(req.user.id, req.params.id, req.params.aid)
      return { ok: true }
    })
  })

  /* ───────── the student ───────── */

  const P = { type: 'object', properties: { code: CODE } }
  app.get('/t/:code', { preHandler: app.optionalAuth, config: { rateLimit: { max: 60, timeWindow: '1 minute' } }, schema: { tags: ['quiz'], params: P } }, async (req) =>
    quiz.cover(req.params.code, req.user),
  )

  app.post(
    '/t/:code/start',
    {
      preHandler: app.authenticate,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['quiz'],
        params: P,
        body: { type: 'object', required: ['firstName', 'lastName'], additionalProperties: false, properties: { firstName: NAME, lastName: NAME, group: { type: 'string', maxLength: 40 } } },
      },
    },
    async (req) => {
      const firstName = line(req.body.firstName, 60)
      const lastName = line(req.body.lastName, 60)
      if (!firstName || !lastName) throw new AppError(400, 'QUIZ_NAME', 'Ism va familiyangizni yozing')
      return quiz.start(req.params.code, req.user, { firstName, lastName, group: line(req.body.group, 40) })
    },
  )

  const RUN_BODY = { type: 'object', required: ['answers'], additionalProperties: false, properties: { answers: ANSWERS, leaves: { type: 'integer', minimum: 0, maximum: 999 } } }
  app.put(
    '/t/:code/answers',
    { preHandler: app.authenticate, config: { rateLimit: { max: 240, timeWindow: '1 minute' } }, schema: { tags: ['quiz'], params: P, body: RUN_BODY } },
    async (req) => quiz.save(req.params.code, req.user, req.body),
  )
  app.post(
    '/t/:code/finish',
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { tags: ['quiz'], params: P, body: RUN_BODY } },
    async (req) => quiz.finish(req.params.code, req.user, req.body),
  )
}
