// Instagram auto-replies — HTTP side.
// Public (/api/v1/ig):
//   GET  /webhook              Meta's subscription check (hub.challenge)
//   POST /webhook              comments / messages / button taps (X-Hub-Signature-256 checked)
//   GET  /oauth/callback       back from Instagram Login → the account is saved → /admin#integrations
//   GET  /go/:id               the link button: counts the click, then redirects
//   GET  /media/:file          a picture attached to the last message (JPEG, Instagram fetches it)
// Admin (/api/v1/admin/instagram…, inside the guarded scope):
//   GET    /instagram                      app settings, accounts, chat-bots with numbers, recent runs, events
//   PUT    /instagram/app                  { appId, appSecret? }
//   POST   /instagram/connect              → { url } to open Instagram Login
//   POST   /instagram/accounts/:id/subscribe   switch webhooks on again
//   DELETE /instagram/accounts/:id
//   GET    /instagram/accounts/:id/media   the latest posts / reels (for «Tanlangan»)
//   POST   /instagram/rules   PUT /instagram/rules/:id   PATCH /instagram/rules/:id {active}   DELETE /instagram/rules/:id
//   POST   /instagram/media                { image: data URL } → { url }
import { createReadStream } from 'node:fs'
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import sharp from 'sharp'
import { AppError, badRequest, notFound } from '../../lib/errors.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import {
  IG_BUTTON_MAX,
  IG_KEYWORD_MAX,
  IG_KEYWORDS_MAX,
  IG_REMIND_MINUTES,
  IG_REPLIES_MAX,
  IG_REPLY_MAX,
  IG_RULE_NAME_MAX,
  IG_TEXT_MAX,
} from '../../../../shared/instagram.js'

const MEDIA_RE = /^igm_[A-Za-z0-9]{16}\.jpg$/
const idParams = { type: 'object', properties: { id: { type: 'string', maxLength: 64 } } }
const str = (max, min = 0) => ({ type: 'string', minLength: min, maxLength: max })
const step = (withUrl) => ({
  type: 'object',
  required: ['text', 'button'],
  additionalProperties: false,
  properties: {
    text: str(IG_TEXT_MAX, 1),
    button: str(IG_BUTTON_MAX, 1),
    ...(withUrl ? { url: { type: 'string', maxLength: 1000, pattern: '^https?://' }, image: { anyOf: [{ type: 'string', maxLength: 1000, pattern: '^https?://' }, { type: 'null' }] } } : {}),
  },
})
const ruleProps = {
  accountId: str(64, 1),
  name: str(IG_RULE_NAME_MAX, 1),
  active: { type: 'boolean' },
  triggers: {
    type: 'object',
    additionalProperties: false,
    required: ['comment', 'dm', 'share'],
    properties: { comment: { type: 'boolean' }, dm: { type: 'boolean' }, share: { type: 'boolean' } },
  },
  match: { type: 'string', enum: ['any', 'keywords'] },
  keywords: { type: 'array', maxItems: IG_KEYWORDS_MAX, items: str(IG_KEYWORD_MAX, 1) },
  exact: { type: 'boolean' },
  mediaScope: { type: 'string', enum: ['all', 'selected'] },
  mediaIds: { type: 'array', maxItems: 100, items: str(64, 1) },
  followCheck: { type: 'boolean' },
  steps: {
    type: 'object',
    additionalProperties: false,
    required: ['greeting', 'notFollowing', 'final'],
    properties: { greeting: step(false), notFollowing: step(false), final: { ...step(true), required: ['text', 'button', 'url'] } },
  },
  commentReplies: {
    type: 'object',
    additionalProperties: false,
    required: ['enabled', 'texts'],
    properties: { enabled: { type: 'boolean' }, texts: { type: 'array', maxItems: IG_REPLIES_MAX, items: str(IG_REPLY_MAX) } },
  },
  reminder: {
    type: 'object',
    additionalProperties: false,
    required: ['enabled', 'minutes', 'text'],
    properties: { enabled: { type: 'boolean' }, minutes: { type: 'integer', enum: IG_REMIND_MINUTES }, text: str(IG_TEXT_MAX) },
  },
}
const ruleBody = { type: 'object', additionalProperties: false, required: Object.keys(ruleProps).filter((k) => k !== 'active'), properties: ruleProps }

/** Words the rule needs to make sense, beyond the schema. */
function checkRule(b) {
  if (!b.triggers.comment && !b.triggers.dm && !b.triggers.share) throw badRequest('Kamida bitta işga tuşiriş şartini tanlang')
  const words = [...new Set(b.keywords.map((k) => k.trim()).filter(Boolean))]
  if (b.match === 'keywords' && !words.length && (b.triggers.comment || b.triggers.dm)) throw badRequest('Kamida bitta kalit söz kiriting')
  if (b.mediaScope === 'selected' && !b.mediaIds.length && b.triggers.comment) throw badRequest('Kamida bitta post tanlang yoki «Barça publikatsiyalar»ni qoldiring')
  if (b.commentReplies.enabled && !b.commentReplies.texts.some((t) => t.trim())) throw badRequest('Izohga javob matnini yozing yoki uni öçiring')
  if (b.reminder.enabled && !b.reminder.text.trim()) throw badRequest('Eslatma matnini yozing yoki uni öçiring')
  return { ...b, keywords: words, commentReplies: { ...b.commentReplies, texts: b.commentReplies.texts.map((t) => t.trim()).filter(Boolean) } }
}

/** Public routes, prefix /api/v1/ig. */
export async function instagramPublicRoutes(app) {
  const { instagram: ig, config, storage } = app.ctx

  // Meta signs the exact bytes it sent → keep them (this scope only)
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'buffer', bodyLimit: 1048576 }, (req, body, done) => {
    req.rawBody = body
    try {
      done(null, body.length ? JSON.parse(body.toString('utf8')) : {})
    } catch {
      done(badRequest('JSON notöğri'))
    }
  })

  app.get('/webhook', { schema: { hide: true }, config: { rateLimit: false } }, async (req, reply) => {
    const challenge = await ig.verifyHook(req.query ?? {})
    if (challenge == null) return reply.status(403).type('text/plain').send('forbidden')
    return reply.type('text/plain').send(challenge)
  })

  app.post('/webhook', { schema: { hide: true }, config: { rateLimit: false } }, async (req, reply) => {
    if (!(await ig.signatureOk(req.rawBody ?? Buffer.alloc(0), req.headers['x-hub-signature-256']))) {
      req.log.warn('instagram: webhook with a bad signature')
      return reply.status(403).send({ ok: false })
    }
    // answer at once (Meta retries slow hooks); the work goes on in the background
    ig.handleWebhook(req.body).catch((err) => req.log.warn({ err }, 'instagram: webhook failed'))
    return { ok: true }
  })

  app.get('/oauth/callback', { schema: { hide: true } }, async (req, reply) => {
    const back = (q) => reply.redirect(`${config.appUrl}/admin?${new URLSearchParams(q)}#integrations`)
    if (req.query?.error) return back({ ig: 'error', msg: String(req.query.error_description ?? req.query.error).slice(0, 200) })
    try {
      const acc = await ig.finishOAuth({ code: req.query?.code, state: req.query?.state })
      return back({ ig: 'ok', user: acc.username })
    } catch (err) {
      req.log.warn({ err }, 'instagram: connect failed')
      return back({ ig: 'error', msg: String(err.message).slice(0, 200) })
    }
  })

  app.get('/go/:id', { schema: { hide: true, params: idParams } }, async (req, reply) => {
    const url = await ig.click(req.params.id).catch(() => null)
    return reply.redirect(url && /^https?:\/\//.test(url) ? url : config.appUrl)
  })

  app.get('/media/:file', { schema: { hide: true, params: { type: 'object', properties: { file: { type: 'string', maxLength: 40 } } } } }, async (req, reply) => {
    if (!MEDIA_RE.test(req.params.file)) throw notFound('Rasm topilmadi')
    const key = `ig/${req.params.file}`
    if (!(await storage.exists(key))) throw notFound('Rasm topilmadi')
    reply.header('cache-control', 'public, max-age=31536000, immutable').type('image/jpeg')
    return reply.send(createReadStream(storage.pathOf(key)))
  })
}

/** Admin routes (inside the guarded admin scope). */
export async function instagramAdminRoutes(admin) {
  const { instagram: ig, storage, config } = admin.ctx
  const fail = (err) => {
    throw new AppError(502, 'INSTAGRAM', `Instagram: ${err.message}`)
  }

  admin.get('/instagram', { schema: { hide: true } }, async () => {
    const [appSettings, accounts, rules, runs] = await Promise.all([ig.publicApp(), ig.listAccounts(), ig.listRules(), ig.recentRuns(40)])
    return { app: appSettings, accounts, rules, runs, events: ig.events() }
  })

  admin.put(
    '/instagram/app',
    {
      schema: {
        hide: true,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['appId'],
          properties: { appId: { type: 'string', pattern: '^[0-9]{5,25}$' }, appSecret: { type: 'string', maxLength: 64, pattern: '^[A-Za-z0-9]*$' } },
        },
      },
    },
    async (req) => ig.saveApp(req.body),
  )

  admin.post('/instagram/connect', { schema: { hide: true } }, async () => {
    const url = await ig.connectUrl()
    if (!url) throw badRequest('Avval Meta ilovasining App ID va App Secret kalitini saqlang')
    return { url }
  })

  admin.post('/instagram/accounts/:id/subscribe', { schema: { hide: true, params: idParams } }, async (req) => {
    const acc = await ig.resubscribe(req.params.id).catch(fail)
    if (!acc) throw notFound('Akkaunt topilmadi')
    return acc
  })

  admin.delete('/instagram/accounts/:id', { schema: { hide: true, params: idParams } }, async (req) => {
    const rows = await ig.removeAccount(req.params.id)
    if (!rows.length) throw notFound('Akkaunt topilmadi')
    return { ok: true }
  })

  admin.get('/instagram/accounts/:id/media', { schema: { hide: true, params: idParams } }, async (req) => {
    const items = await ig.listMedia(req.params.id).catch(fail)
    if (!items) throw notFound('Akkaunt topilmadi')
    return { items }
  })

  admin.post('/instagram/rules', { schema: { hide: true, body: ruleBody } }, async (req, reply) => {
    const rule = await ig.createRule(checkRule(req.body))
    if (!rule) throw notFound('Akkaunt topilmadi')
    return reply.status(201).send(rule)
  })

  admin.put('/instagram/rules/:id', { schema: { hide: true, params: idParams, body: ruleBody } }, async (req) => {
    const rule = await ig.updateRule(req.params.id, checkRule(req.body))
    if (!rule) throw notFound('Çat-bot topilmadi')
    return rule
  })

  admin.patch(
    '/instagram/rules/:id',
    { schema: { hide: true, params: idParams, body: { type: 'object', required: ['active'], additionalProperties: false, properties: { active: { type: 'boolean' } } } } },
    async (req) => {
      const rule = await ig.updateRule(req.params.id, { active: req.body.active })
      if (!rule) throw notFound('Çat-bot topilmadi')
      return rule
    },
  )

  admin.delete('/instagram/rules/:id', { schema: { hide: true, params: idParams } }, async (req) => {
    if (!(await ig.deleteRule(req.params.id))) throw notFound('Çat-bot topilmadi')
    return { ok: true }
  })

  admin.post(
    '/instagram/media',
    {
      bodyLimit: 12 * 1048576,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { hide: true, body: { type: 'object', required: ['image'], additionalProperties: false, properties: { image: { type: 'string', maxLength: 12 * 1048576 } } } },
    },
    async (req) => {
      const m = /^data:image\/(jpeg|png|webp|gif|avif);base64,([A-Za-z0-9+/=]+)$/.exec(req.body.image)
      if (!m) throw badRequest('Rasm formati notöğri (JPG, PNG, WebP)')
      let out
      try {
        out = await sharp(Buffer.from(m[2], 'base64'), { limitInputPixels: 60e6 })
          .rotate()
          .resize({ width: 1440, height: 1440, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: 86, mozjpeg: true })
          .toBuffer()
      } catch {
        throw badRequest('Rasmni öqib bölmadi')
      }
      const file = `${newId(ID_PREFIX.igMedia)}.jpg`
      const path = storage.pathOf(`ig/${file}`)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, out)
      return { url: `${config.appUrl}/api/v1/ig/media/${file}` }
    },
  )
}
