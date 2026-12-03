import { randomBytes } from 'node:crypto'
import { readdir, stat } from 'node:fs/promises'
import { sign, verifySignature } from '../../lib/crypto.js'
import { cleanName, contentDisposition } from '../../lib/filetypes.js'
import { badRequest, notFound, tooLarge } from '../../lib/errors.js'
import { limitsFor } from '../plans/plans.js'

const fileParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^fil_[A-Za-z0-9]{16}$' } } }
// Hand-off: a file made in the browser (a deck's PDF, a .docx …) parked for a few minutes under a signed
// https link, for clients that can't save a blob: the Telegram Mini App (WebApp.downloadFile wants a URL).
const HANDOFF_DIR = '.handoff'
const HANDOFF_TTL_MS = 30 * 60_000
const HANDOFF_MAX_MB = 200
const HANDOFF_DIR_MAX = 4 * 1024 ** 3 // all parked files together; beyond it new hand-offs wait for the sweep
// Telegram asks for this on the file so Telegram Web (a page on web.telegram.org) may fetch it; the link is
// signed and short-lived, so any origin may read it
const TELEGRAM_CORS = 'https://web.telegram.org'
const handoffParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[A-Za-z0-9_-]{22}$' } } }
const handoffQuery = {
  type: 'object',
  required: ['exp', 'sig', 'name'],
  properties: { exp: { type: 'string' }, sig: { type: 'string' }, name: { type: 'string', maxLength: 200 }, type: { type: 'string', maxLength: 120 } },
}
// anything a browser could run as a page or script goes out as plain bytes (it is a download either way)
const safeMime = (m) => (/^[a-z]+\/[a-z0-9.+-]+$/i.test(m ?? '') && !/html|svg|xml|javascript|ecmascript/i.test(m) ? m : 'application/octet-stream')

const signedQuery = {
  type: 'object',
  required: ['exp', 'sig'],
  properties: { exp: { type: 'string' }, sig: { type: 'string' }, download: { type: 'string' } },
}

/** @param {import('fastify').FastifyInstance} app */
export default async function fileRoutes(app) {
  const { files, storage, pool } = app.ctx
  const rendering = new Map() // thumbKey → in-flight render, so a burst of requests renders once
  const signedLimit = { rateLimit: { max: 1500, timeWindow: '1 minute' } } // grids load many thumbnails
  const handoffSecret = `${app.ctx.config.auth.jwtSecret}:handoff`
  const handoffPayload = (id, name, type, exp) => `${id}\n${name}\n${type}\n${exp}`

  /** Drop hand-off files older than their link; → bytes still parked. */
  async function sweepHandoffs() {
    let names = []
    try {
      names = await readdir(storage.pathOf(HANDOFF_DIR))
    } catch {
      return 0
    }
    const cutoff = Date.now() - HANDOFF_TTL_MS - 60_000
    let kept = 0
    for (const n of names) {
      const key = `${HANDOFF_DIR}/${n}`
      try {
        const s = await stat(storage.pathOf(key))
        if (s.mtimeMs < cutoff) await storage.remove(key)
        else kept += s.size
      } catch {
        /* already gone */
      }
    }
    return kept
  }

  app.get('/handoff/:id', { config: signedLimit, schema: { tags: ['files'], summary: 'Brauzerda yaratilgan faylni yuklab oliş (imzolangan havola)', params: handoffParams, querystring: handoffQuery } }, async (req, reply) => {
    const { id } = req.params
    const { exp, sig, name, type = '' } = req.query
    const e = Number(exp)
    if (!Number.isFinite(e) || e < Date.now() || !verifySignature(handoffSecret, handoffPayload(id, name, type, exp), sig)) throw notFound('Havola eskirgan — faylni qaytadan yuklab oling')
    const key = `${HANDOFF_DIR}/${id}`
    if (!(await storage.exists(key))) throw notFound('Fayl topilmadi — qaytadan yuklab oling')
    reply
      .header('Content-Type', safeMime(type))
      .header('Content-Length', await storage.size(key))
      .header('Content-Disposition', contentDisposition(name))
      .header('Cache-Control', 'private, no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Access-Control-Allow-Origin', TELEGRAM_CORS)
    return reply.send(storage.stream(key))
  })

  /* ── Signed (header-less) routes: <img src>, <a download>, pdf.js ── */

  app.get('/:id/content', { config: signedLimit, schema: { tags: ['files'], summary: 'Fayl mazmuni (imzolangan havola)', params: fileParams, querystring: signedQuery } }, async (req, reply) => {
    const { id } = req.params
    if (!files.verifyUrl(id, 'content', req.query.exp, req.query.sig)) throw notFound('Havola eskirgan — sahifani yangilang')
    const f = await files.getById(id)
    reply
      .header('Content-Type', f.mime)
      .header('Content-Length', f.size)
      .header('Content-Disposition', contentDisposition(f.name, req.query.download === undefined))
      .header('Cache-Control', 'private, max-age=3600')
      .header('X-Content-Type-Options', 'nosniff')
    // a download link handed to Telegram (WebApp.downloadFile) — Telegram Web fetches it from its own origin
    if (req.query.download !== undefined && !reply.hasHeader('Access-Control-Allow-Origin')) reply.header('Access-Control-Allow-Origin', TELEGRAM_CORS)
    // never let uploaded HTML/SVG run as a page on the API origin
    if (/html|svg/.test(f.mime)) reply.header('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox")
    return reply.send(storage.stream(f.storageKey))
  })

  app.get('/:id/thumbnail', { config: signedLimit, schema: { tags: ['files'], summary: 'Kiçik rasm (PDF 1-sahifa yoki rasm), WebP', params: fileParams, querystring: signedQuery } }, async (req, reply) => {
    const { id } = req.params
    if (!files.verifyUrl(id, 'thumbnail', req.query.exp, req.query.sig)) throw notFound('Havola eskirgan — sahifani yangilang')
    const f = await files.getById(id)
    if (f.kind !== 'pdf' && f.kind !== 'image') throw notFound('Bu fayl uçun kiçik rasm yöq')
    const thumbKey = `${f.storageKey}.thumb.webp`
    if (!(await storage.exists(thumbKey))) {
      if (!rendering.has(thumbKey)) {
        const task = pool
          .run({ kind: 'thumbnail', input: { path: storage.pathOf(f.storageKey), kind: f.kind }, out: storage.pathOf(thumbKey) }, { priority: true })
          .finally(() => rendering.delete(thumbKey))
        rendering.set(thumbKey, task)
      }
      try {
        await rendering.get(thumbKey)
      } catch {
        throw notFound('Kiçik rasmni yaratib bölmadi')
      }
    }
    reply.header('Content-Type', 'image/webp').header('Cache-Control', 'private, max-age=86400')
    return reply.send(storage.stream(thumbKey))
  })

  /* ── Authenticated routes ── */

  app.register(async (authed) => {
    authed.addHook('preHandler', app.authenticate)

    authed.post(
      '/',
      {
        schema: {
          tags: ['files'],
          summary: 'Fayl(lar) yuklaş — multipart/form-data, maydon nomi: file',
          consumes: ['multipart/form-data'],
        },
      },
      async (req, reply) => {
        if (!req.isMultipart()) throw badRequest('Fayl multipart/form-data körinişida yuborilişi kerak')
        const limits = limitsFor(req.user)
        const saved = []
        try {
          for await (const part of req.files({ limits: { fileSize: limits.maxFileMb * 1048576, files: limits.maxFilesPerJob } })) {
            saved.push(await files.saveUpload(req.user, part))
          }
        } catch (err) {
          // all-or-nothing: drop what this request already stored
          await Promise.all(saved.map((f) => files.remove(req.user, f.id).catch(() => {})))
          throw err
        }
        if (!saved.length) throw badRequest('Heç qanday fayl yuborilmadi')
        reply.status(201)
        return { files: saved.map(files.toPublic) }
      },
    )

    authed.post(
      '/handoff',
      {
        // a deck or two a minute is plenty; each may be up to HANDOFF_MAX_MB
        config: { rateLimit: { max: 20, timeWindow: '10 minutes' } },
        schema: { tags: ['files'], summary: 'Brauzerda yaratilgan faylni qisqa muddatli havolaga aylantiriş (Telegram ilovasi uçun)', consumes: ['multipart/form-data'] },
      },
      async (req, reply) => {
        if (!req.isMultipart()) throw badRequest('Fayl multipart/form-data körinişida yuborilişi kerak')
        if ((await sweepHandoffs()) > HANDOFF_DIR_MAX) throw tooLarge('Server band — bir necha daqiqadan keyin qayta urinib köring')
        const part = await req.file({ limits: { fileSize: HANDOFF_MAX_MB * 1048576, files: 1 } })
        if (!part) throw badRequest('Heç qanday fayl yuborilmadi')
        const id = randomBytes(16).toString('base64url')
        const key = `${HANDOFF_DIR}/${id}`
        const { size } = await storage.putStream(key, part.file, { maxBytes: HANDOFF_MAX_MB * 1048576 })
        if (!size) {
          await storage.remove(key)
          throw badRequest('Fayl böş')
        }
        const name = cleanName(part.filename, 'fayl').slice(0, 160)
        const type = safeMime(part.mimetype)
        const exp = String(Date.now() + HANDOFF_TTL_MS)
        const sig = sign(handoffSecret, handoffPayload(id, name, type, exp))
        const q = new URLSearchParams({ name, type, exp, sig })
        reply.status(201)
        return { url: `/api/v1/files/handoff/${id}?${q}`, name, size }
      },
    )

    authed.get(
      '/',
      {
        schema: {
          tags: ['files'],
          summary: 'Mening fayllarim',
          querystring: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['pdf', 'image', 'document', 'spreadsheet', 'presentation', 'text', 'archive', 'other'] },
              source: { type: 'string', enum: ['upload', 'tool'] },
              limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
              before: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      async (req) => {
        const rows = await files.list(req.user, req.query)
        return { files: rows.map(files.toPublic), next: rows.length === req.query.limit ? rows.at(-1).createdAt : null }
      },
    )

    authed.get('/:id', { schema: { tags: ['files'], summary: 'Fayl maʼlumoti', params: fileParams } }, async (req) => files.toPublic(await files.get(req.user, req.params.id)))

    authed.patch(
      '/:id',
      {
        schema: {
          tags: ['files'],
          summary: 'Nomini özgartiriş yoki doimiy saqlaş (Premium)',
          params: fileParams,
          body: { type: 'object', additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 160 }, keep: { type: 'boolean' } } },
        },
      },
      async (req) => files.toPublic(await files.update(req.user, req.params.id, req.body)),
    )

    authed.delete('/:id', { schema: { tags: ['files'], summary: 'Faylni öçiriş', params: fileParams } }, async (req) => {
      await files.remove(req.user, req.params.id)
      return { ok: true }
    })
  })
}
