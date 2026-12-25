// Pictures from a web image search (serper.dev → Google Images), used when the free libraries
// (Wikimedia Commons, Openverse) have nothing that really shows a slide's subject — so a deck's
// picture frames are not left empty.
//
// Web pictures live on other sites: they may vanish, refuse hotlinking or be served without CORS
// (the editor could not export them). So the picture the judge picks is downloaded once (with the
// same SSRF guard as pasted image links), made a 1600 px JPEG and kept on our disk; the deck points
// at /api/v1/ai/pic/<id>.jpg. Watermarked stock sites are skipped. The credit names the source page.
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import sharp from 'sharp'
import { fetchImage } from '../photos/fetchImage.js'
import { createCooldown, retryAfterMs } from './cooldown.js'

const SEARCH_URL = 'https://google.serper.dev/images'
const PER_QUERY = 6
const LOAD_MS = 9000
const FULL = 1600
const THUMB = 360
export const PIC_DIR = 'aipics'
export const PIC_ROUTE = '/api/v1/ai/pic/'

/** Stock sites put a watermark on every preview; social sites serve crops and avatars. */
const SKIP = /(^|\.)(shutterstock|alamy|gettyimages|istockphoto|dreamstime|123rf|depositphotos|vecteezy|freepik|canstockphoto|bigstockphoto|pond5|agefotostock|stock\.adobe|adobestock|pinterest|pinimg|facebook|fbsbx|instagram|tiktok|x|twitter|lookaside)\./i

const idOf = (src) => createHash('sha256').update(src).digest('hex').slice(0, 32)
export const picKey = (id) => `${PIC_DIR}/${id}.jpg`
export const isPicId = (id) => /^[0-9a-f]{32}$/.test(id)

/**
 * @param {{ key: string, storage: object, log?: object, fetchImpl?: typeof fetch, load?: typeof fetchImage }} o
 * @returns {{ find(q: string): Promise<object[]>, load(c: object): Promise<object|null>, keep(c: object): Promise<{url: string, credit: object}|null> }}
 */
export function createWebImages({ key, storage, log, fetchImpl = fetch, load = fetchImage }) {
  const cool = createCooldown('serper images', log)
  return {
    /** Candidates for a search: big enough, not too narrow or tall, not from a stock or social site. */
    async find(q) {
      // out of credits, wrong key or rate-limited: no searches for a while (each would fail the same way)
      if (cool.paused()) return []
      const res = await fetchImpl(SEARCH_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({ q, num: 20 }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        if (res.status === 401 || res.status === 403) cool.pause(60 * 60_000, `key refused (${res.status})`)
        else if (res.status === 402 || res.status === 429) cool.pause(retryAfterMs(res, 15 * 60_000), `limit (${res.status})`)
        else if (/credit|balance|quota/i.test(text)) cool.pause(30 * 60_000, 'no credits')
        else throw new Error(`serper images HTTP ${res.status}`)
        return []
      }
      const json = await res.json()
      const out = []
      for (const r of json.images ?? []) {
        const src = String(r.imageUrl ?? '')
        if (!/^https?:\/\//.test(src)) continue
        let host = ''
        try {
          host = new URL(src).hostname
          if (r.link) host = `${host} ${new URL(r.link).hostname}`
        } catch {
          continue
        }
        if (host.split(' ').some((h) => SKIP.test(`.${h}`))) continue
        const w = Number(r.imageWidth) || 0
        const h = Number(r.imageHeight) || 0
        if ((w && w < 640) || (h && h < 420) || (w && h && (w / h > 2.6 || w / h < 0.5))) continue
        const id = idOf(src)
        out.push({
          id,
          src,
          url: `${PIC_ROUTE}${id}.jpg`,
          title: String(r.title ?? '').slice(0, 120),
          credit: { source: String(r.domain ?? r.source ?? '').slice(0, 80) || 'Web', author: null, license: null, link: /^https?:\/\//.test(r.link ?? '') ? r.link : null },
        })
        if (out.length >= PER_QUERY) break
      }
      return out
    },

    /** The candidate's real picture, read now (so a picked one surely loads), with a small copy for the judge. */
    async load(c) {
      try {
        const { body } = await load(c.src, { signal: AbortSignal.timeout(LOAD_MS) })
        const img = sharp(body, { failOn: 'none', limitInputPixels: 80_000_000, animated: false }).rotate()
        const meta = await img.metadata()
        if ((meta.width ?? 0) < 600 || (meta.height ?? 0) < 380) return null
        const full = await img.clone().resize({ width: FULL, height: FULL, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer()
        const small = await sharp(full).resize({ width: THUMB }).jpeg({ quality: 70 }).toBuffer()
        return { ...c, full, media: 'image/jpeg', data: small.toString('base64') }
      } catch (err) {
        log?.debug?.({ err: err.message, src: c.src.slice(0, 160) }, 'web picture not loaded')
        return null
      }
    },

    /** Keeps the picked picture on disk; its address in the deck. */
    async keep(c) {
      const path = storage.pathOf(picKey(c.id))
      if (!(await storage.exists(picKey(c.id)))) {
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, c.full)
      }
      return { url: c.url, credit: c.credit }
    },
  }
}
