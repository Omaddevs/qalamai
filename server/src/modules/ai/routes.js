// AI endpoints, streamed as JSON Lines:
//   {"type":"start","balance":…} … events … {"type":"done"}
//   or, if it fails part-way, {"type":"error","code":…,"message":…} (the coins are given back).
// The charge happens before the stream starts, so "not enough coins" is an ordinary error answer.
// A {"type":"ping"} line every 15 s keeps proxies from closing a quiet stream while the model thinks.
//
//   POST /ai/deck — a presentation (topic or a document's text: material, brief or proposal)
//   POST /ai/brief — reads a brief / proposal before the deck (plain JSON, no coins)
//   POST /ai/fill — the missing pieces of a document type (referat, kurs ishi …) or a small slide document
//   POST /ai/narrate — «AI taqdimotchi»: the spoken script of a deck, with pen cues
//   POST /ai/handwriting — «Qöl yozuvi → Word»: photos of handwritten pages → document blocks
import { PassThrough } from 'node:stream'
import { AppError } from '../../lib/errors.js'
import { ACTION_BY_TYPE, docCost, docPages } from '../../../../shared/coins.js'
import { createAi } from './service.js'
import { createWebImages } from './webImages.js'
import { BRIEF_MAX, DECK_LANGS, DECK_TYPES, NEEDS_MAX, PLAN_FIXED, PLAN_MAX, SOURCE_MAX, SOURCE_ROLES, SOURCES_MAX } from './deck.js'
import { KIND_NAMES } from './fill.js'
import { ANCHORS_MAX, LENGTHS, NARRATE_MAX_SLIDES, TONES } from './narrate.js'
import { HW_IMAGE_MAX, HW_MAX_PAGES, HW_MEDIA, HW_MODES } from './handwriting.js'
import { SCRIPTS, SCRIPT_IDS } from '../../../../shared/deckScripts.js'

const off = () => new AppError(503, 'AI_OFF', 'AI hozirça ulanmagan')
const REF = { type: 'string', minLength: 6, maxLength: 80, pattern: '^[A-Za-z0-9:_-]+$' }
const DOC_KINDS = ['Referat', 'Kurs işi', 'Mustaqil iş', 'Diplom işi', 'Dissertatsiya', 'Maqola', 'Dars işlanma', 'Öquv qöllanma', 'Biznes reja'] // i18n-ignore (type ids)
const CARD_KINDS = ['Hisobot', 'Portfolio', 'Taklifnoma']
/** The most pages a one-price document (biznes reja ≈ 10–15, dars işlanma ≈ 2) is written to. */
const FLAT_DOC_PAGES = 15
/** How long a document waits for its browser's count of sheets before it finishes as it is. */
const MEASURE_WAIT = 30_000

/** @param {import('fastify').FastifyInstance} app */
export default async function aiRoutes(app) {
  const { config, coins } = app.ctx
  // pictures the free libraries lack come from a web image search (serper.dev), kept on our disk
  const serper = config.originality?.search?.provider === 'serper' ? config.originality.search.key : null
  const web = serper ? createWebImages({ key: serper, storage: app.ctx.storage, log: app.log }) : null
  const ai = app.ctx.ai ?? (config.ai ? createAi(config.ai, { log: app.log, web, meter: app.ctx.aiMeter }) : null)

  app.addHook('preHandler', app.authenticate)

  /**
   * Charges `action` once for `ref`, then streams what `work(send, signal)` emits. Refunds on failure
   * or when the browser goes away before the end.
   */
  async function streamJob(req, reply, { action, ref, topic, qty = 1, price = null, meta = {} }, work) {
    if (!ai) throw off()
    // one paid ref = one result: a ref that was seen before (used, or refunded) is not free again
    const paid = await coins.spend(req.user, action, { qty, ref, price, meta: { ...meta, topic: String(topic ?? '').slice(0, 300), ai: true } })
    if (paid.repeated) throw new AppError(409, 'REF_USED', 'Bu tölov allaqaçon işlatilgan')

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
      send({ type: 'start', balance: paid.balance })
      try {
        const res = await work(send, abort.signal)
        send({ type: 'done', ...res })
      } catch (err) {
        if (abort.signal.aborted) req.log.info({ action }, 'ai cancelled by the client')
        else req.log.error({ err, action }, 'ai failed')
        const back = await coins.refund(req.user, ref).catch(() => null)
        const own = err.code?.startsWith?.('AI_')
        send({
          type: 'error',
          code: own ? err.code : 'AI_FAILED',
          message: own ? err.message : 'AI javob bermadi — coin qaytarildi, birozdan keyin qayta urinib köring.',
          balance: back?.balance,
        })
      } finally {
        clearInterval(ping)
        out.end()
      }
    })()

    reply
      .header('content-type', 'application/x-ndjson; charset=utf-8')
      .header('cache-control', 'no-cache, no-transform')
      .header('x-accel-buffering', 'no')
    return reply.send(out)
  }

  app.post(
    '/deck',
    {
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
      schema: {
        tags: ['ai'],
        summary: 'AI taqdimot (slaydlar birma-bir keladi, JSON Lines)',
        body: {
          type: 'object',
          required: ['plans', 'slides', 'lang', 'ref'],
          additionalProperties: false,
          properties: {
            topic: { type: 'string', maxLength: 300 },
            plans: { type: 'integer', minimum: 1, maximum: PLAN_MAX },
            slides: { type: 'integer', minimum: 5, maximum: 30 },
            lang: { type: 'string', enum: DECK_LANGS },
            ref: REF,
            // the picked design's layout family: page types the model favours where the content fits
            prefer: { type: 'array', maxItems: 12, items: { type: 'string', enum: DECK_TYPES } },
            // a document read in the browser: only its text comes here, and it is not stored
            source: {
              type: 'object',
              required: ['name', 'text'],
              additionalProperties: false,
              properties: {
                name: { type: 'string', minLength: 1, maxLength: 200 },
                text: { type: 'string', minLength: 50, maxLength: SOURCE_MAX },
                outline: { type: 'array', maxItems: PLAN_MAX, items: { type: 'string', maxLength: 120 } },
                // 'brief': the task the deck must fulfil (its requirements in needs); 'proposal': a project to present
                role: { type: 'string', enum: SOURCE_ROLES },
                needs: { type: 'array', maxItems: NEEDS_MAX, items: { type: 'string', maxLength: 200 } },
              },
            },
            // several documents of one deck, each with its role (a brief with its proposal, and material)
            sources: {
              type: 'array',
              minItems: 1,
              maxItems: SOURCES_MAX,
              items: {
                type: 'object',
                required: ['name', 'text'],
                additionalProperties: false,
                properties: {
                  name: { type: 'string', minLength: 1, maxLength: 200 },
                  text: { type: 'string', minLength: 50, maxLength: SOURCE_MAX },
                  role: { type: 'string', enum: SOURCE_ROLES },
                },
              },
            },
            // the plan and the requirements read from the documents together (POST /brief with docs)
            outline: { type: 'array', maxItems: PLAN_MAX, items: { type: 'string', maxLength: 120 } },
            needs: { type: 'array', maxItems: NEEDS_MAX, items: { type: 'string', maxLength: 200 } },
            // 'ai': the AI designs the deck for its topic (no template picked)
            design: { type: 'string', enum: ['ai'] },
            // write everything in its own words (anti-plagiarism)
            original: { type: 'boolean' },
            // a scripted design (shared/deckScripts.js): the deck has its pages, in its order
            script: { type: 'string', enum: SCRIPT_IDS },
          },
        },
      },
    },
    async (req, reply) => {
      const { lang, ref, source = null, sources = null, outline = null, needs = null, prefer = [] } = req.body
      const script = req.body.script ?? null
      const topic = (req.body.topic ?? '').trim()
      const files = sources ?? (source ? [source] : [])
      if (topic.length < 2 && !files.length) throw new AppError(400, 'TOPIC_REQUIRED', 'Mavzuni yozing')
      if (files.reduce((a, d) => a + d.text.length, 0) > SOURCE_MAX) throw new AppError(413, 'SOURCE_TOO_LONG', 'Fayllar matni juda uzun')
      // a scripted deck has exactly the pages asked for (no agenda or conclusion of its own): the plan fits in them
      const slides = script ? req.body.slides : Math.max(req.body.slides, req.body.plans + PLAN_FIXED)
      const plans = script ? Math.min(req.body.plans, slides - 2, SCRIPTS[script].maxPlans ?? PLAN_MAX) : req.body.plans
      const action = files.length ? 'prezentatsiya-fayl' : 'prezentatsiya'
      const design = req.body.design === 'ai'
      const original = req.body.original === true
      return streamJob(req, reply, { action, ref, topic: topic || files[0].name }, async (send, signal) => {
        const res = await ai.deck({ topic, plans, slides, lang, source, sources, outline, needs, prefer, design: design && !script, original, script }, { emit: send, signal })
        return { slides: res.slides.length }
      })
    },
  )

  // Free, so it is kept small: a small model, a short text and a tight rate limit per account.
  app.post(
    '/brief',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        tags: ['ai'],
        summary: 'Brif / proposal tahlili: mavzu, bölimlar, talablar (bepul)',
        body: {
          type: 'object',
          required: ['lang'],
          additionalProperties: false,
          properties: {
            text: { type: 'string', minLength: 50, maxLength: BRIEF_MAX },
            // several documents read together (a brief and its proposal …); their texts share BRIEF_MAX
            docs: {
              type: 'array',
              minItems: 1,
              maxItems: SOURCES_MAX,
              items: {
                type: 'object',
                required: ['name', 'text', 'role'],
                additionalProperties: false,
                properties: { name: { type: 'string', minLength: 1, maxLength: 200 }, text: { type: 'string', minLength: 50, maxLength: BRIEF_MAX }, role: { type: 'string', enum: SOURCE_ROLES } },
              },
            },
            lang: { type: 'string', enum: DECK_LANGS },
          },
        },
      },
    },
    async (req, reply) => {
      const { text, docs } = req.body
      if (!text && !docs?.length) throw new AppError(400, 'BAD_REQUEST', 'Matn kelmadi')
      if (docs && docs.reduce((a, d) => a + d.text.length, 0) > BRIEF_MAX) throw new AppError(413, 'SOURCE_TOO_LONG', 'Fayllar matni juda uzun')
      if (!ai) throw off()
      const abort = new AbortController()
      // the browser went away before the answer: stop the model call too
      reply.raw.on('close', () => {
        if (!reply.raw.writableFinished) abort.abort()
      })
      try {
        return await ai.brief({ text, docs, lang: req.body.lang }, { signal: abort.signal })
      } catch (err) {
        if (err.code?.startsWith?.('AI_')) throw new AppError(502, err.code, err.message)
        req.log.error({ err }, 'ai brief failed')
        throw new AppError(502, 'AI_FAILED', 'AI javob bermadi — birozdan keyin qayta urinib köring.')
      }
    },
  )

  const task = {
    type: 'object',
    required: ['id', 't'],
    additionalProperties: false,
    properties: {
      id: { type: 'integer', minimum: 0, maximum: 999 },
      t: { type: 'string', enum: ['p', 'list', 'inline', 'cell', 'blocks', 'tests'] },
      w: { type: 'integer', minimum: 1, maximum: 400 },
      n: { type: 'integer', minimum: 1, maximum: 40 },
      h: { type: 'string', maxLength: 200 },
      hint: { type: 'string', maxLength: 600 },
      lead: { type: 'string', maxLength: 120 },
      row: { type: 'string', maxLength: 160 },
      col: { type: 'string', maxLength: 120 },
      items: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 300 } },
    },
  }
  const card = {
    type: 'object',
    additionalProperties: false,
    properties: {
      title: { type: 'string', maxLength: 200 },
      subtitle: { type: 'string', maxLength: 300 },
      bullets: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 400 } },
    },
  }

  app.post(
    '/fill',
    {
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
      schema: {
        tags: ['ai'],
        summary: 'AI hujjat: referat, kurs işi, dars işlanma, biznes reja … (bölaklar birma-bir keladi)',
        body: {
          type: 'object',
          required: ['kind', 'topic', 'lang', 'ref'],
          additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: [...DOC_KINDS, ...CARD_KINDS] },
            topic: { type: 'string', minLength: 2, maxLength: 300 },
            lang: { type: 'string', enum: DECK_LANGS },
            ref: REF,
            pages: { type: 'integer', minimum: 1, maximum: 120 },
            extra: { type: 'string', maxLength: 300 },
            tasks: { type: 'array', minItems: 1, maxItems: 400, items: task },
            slides: { type: 'array', minItems: 1, maxItems: 20, items: card },
            // the browser counts the written document's real A4 sheets when asked (POST /ai/fill/pages)
            measure: { type: 'boolean' },
            // the sheets the structure fills without its prose (title page, contents, lists, references)
            base: { type: 'integer', minimum: 0, maximum: 120 },
          },
        },
      },
    },
    async (req, reply) => {
      const { kind, lang, ref, extra } = req.body
      const topic = req.body.topic.trim()
      const action = ACTION_BY_TYPE[kind]
      if (!action || !KIND_NAMES[kind]) throw new AppError(400, 'BAD_KIND', 'Bunday hujjat turi yöq')
      if (DOC_KINDS.includes(kind)) {
        if (!req.body.tasks?.length) throw new AppError(400, 'BAD_REQUEST', 'Hujjat tuzilmasi kelmadi')
        // a document priced by its pages pays for them (kept inside the type's range); one with a single
        // price (biznes reja, dars işlanma) is written to its own small size whatever the request says
        const pages = docPages(action, req.body.pages) ?? Math.min(FLAT_DOC_PAGES, req.body.pages ?? 10)
        // the app's structures have ~20 prose pieces at most: many more would make the budget meaningless
        if (req.body.tasks.filter((x) => x.t === 'p' || x.t === 'blocks').length > 60) throw new AppError(400, 'BAD_REQUEST', 'Hujjat tuzilmasi juda katta')
        return streamJob(req, reply, { action, ref, topic, price: docCost(action, pages), meta: { pages } }, (send, signal) =>
          ai.doc({ kind, topic, lang, pages, tasks: req.body.tasks, extra, base: req.body.base }, { emit: send, signal, measure: req.body.measure ? askPages(req.user.id, ref, pages, send, signal) : null }),
        )
      }
      if (!req.body.slides?.length) throw new AppError(400, 'BAD_REQUEST', 'Slaydlar kelmadi')
      return streamJob(req, reply, { action, ref, topic }, (send, signal) => ai.cards({ kind, topic, lang, slides: req.body.slides, extra }, { emit: send, signal }))
    },
  )

  /**
   * A document being written asks its browser how many A4 sheets it fills: the stream sends
   * { type: 'measure', round, pages } and waits (MEASURE_WAIT at most) for POST /ai/fill/pages.
   */
  const waiting = new Map() // `${userId}:${ref}` → { round, done }
  function askPages(userId, ref, pages, send, signal) {
    const key = `${userId}:${ref}`
    return (round) =>
      new Promise((resolve) => {
        const finish = (r) => {
          clearTimeout(timer)
          signal.removeEventListener('abort', gone)
          if (waiting.get(key)?.done === finish) waiting.delete(key)
          resolve(r)
        }
        const gone = () => finish(null)
        const timer = setTimeout(gone, MEASURE_WAIT)
        signal.addEventListener('abort', gone, { once: true })
        waiting.set(key, { round, done: finish })
        send({ type: 'measure', round, pages })
      })
  }

  app.post(
    '/fill/pages',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags: ['ai'],
        summary: 'AI hujjat: brauzer sanagan haqiqiy A4 sahifalar va qaysi bölimga qança söz qöşiş kerakligi',
        body: {
          type: 'object',
          required: ['ref', 'round', 'pages'],
          additionalProperties: false,
          properties: {
            ref: REF,
            round: { type: 'integer', minimum: 0, maximum: 10 },
            pages: { type: 'integer', minimum: 0, maximum: 1000 },
            add: {
              type: 'array',
              maxItems: 60,
              items: {
                type: 'object',
                required: ['id', 'words'],
                additionalProperties: false,
                properties: { id: { type: 'integer', minimum: 0, maximum: 400 }, words: { type: 'integer', minimum: 0, maximum: 20000 } },
              },
            },
          },
        },
      },
    },
    async (req) => {
      const { ref, round, pages, add = [] } = req.body
      const wait = waiting.get(`${req.user.id}:${ref}`)
      if (!wait || wait.round !== round) return { ok: false }
      wait.done({ pages, add })
      return { ok: true }
    },
  )

  app.post(
    '/narrate',
    {
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
      schema: {
        tags: ['ai'],
        summary: 'AI taqdimotçi: slaydlar böyiça ma’ruza matni va qalam belgilari (JSON Lines)',
        body: {
          type: 'object',
          required: ['lang', 'ref', 'slides'],
          additionalProperties: false,
          properties: {
            lang: { type: 'string', enum: DECK_LANGS },
            ref: REF,
            title: { type: 'string', maxLength: 300 },
            tone: { type: 'string', enum: TONES },
            length: { type: 'string', enum: Object.keys(LENGTHS) },
            slides: {
              type: 'array',
              minItems: 1,
              maxItems: NARRATE_MAX_SLIDES,
              items: {
                type: 'object',
                required: ['items'],
                additionalProperties: false,
                properties: {
                  items: {
                    type: 'array',
                    maxItems: ANCHORS_MAX,
                    items: {
                      type: 'object',
                      required: ['k'],
                      additionalProperties: false,
                      properties: { k: { type: 'string', enum: ['text', 'image', 'chart'] }, t: { type: 'string', maxLength: 240 } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const { lang, ref, slides, tone = 'lesson', length = 'normal' } = req.body
      const title = (req.body.title ?? '').trim()
      // priced per 10 slides (shared/coins.js 'taqdimotchi')
      const qty = Math.ceil(slides.length / 10)
      return streamJob(req, reply, { action: 'taqdimotchi', ref, topic: title, qty }, (send, signal) => ai.narrate({ lang, title, tone, length, slides }, { emit: send, signal }))
    },
  )

  // the photos come as base64 and go only to the model: nothing is written to disk
  app.post(
    '/handwriting',
    {
      bodyLimit: HW_MAX_PAGES * HW_IMAGE_MAX + 65_536,
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
      schema: {
        tags: ['ai'],
        summary: 'Qöl yozuvi → Word: daftar sahifalari rasmidan matn (JSON Lines)', // i18n-ignore (API docs)
        body: {
          type: 'object',
          required: ['images', 'ref'],
          additionalProperties: false,
          properties: {
            ref: REF,
            mode: { type: 'string', enum: HW_MODES },
            note: { type: 'string', maxLength: 300 },
            images: {
              type: 'array',
              minItems: 1,
              maxItems: HW_MAX_PAGES,
              items: {
                type: 'object',
                required: ['media', 'data'],
                additionalProperties: false,
                properties: {
                  media: { type: 'string', enum: HW_MEDIA },
                  data: { type: 'string', minLength: 100, maxLength: HW_IMAGE_MAX, pattern: '^[A-Za-z0-9+/=]+$' },
                },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const { ref, images, mode = 'pro' } = req.body
      const note = (req.body.note ?? '').trim()
      // priced per photographed page (shared/coins.js 'qolyozma')
      return streamJob(req, reply, { action: 'qolyozma', ref, topic: note || `${images.length} p.`, qty: images.length }, (send, signal) =>
        ai.handwriting({ images, mode, note }, { emit: send, signal }),
      )
    },
  )
}
