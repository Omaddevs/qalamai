// Minimal Telegram Bot API client: method calls plus a long-polling update loop.
// Long polling needs no public HTTPS address, so the bot works on a laptop too.
// Only one process may poll a bot at a time (Telegram answers 409 to the second).
import { request } from 'node:https'

/**
 * fetch() look-alike that connects to a fixed IP while TLS still verifies the real host name.
 * Used where a network blocks api.telegram.org's usual address but not Telegram's other front ends.
 */
export function pinnedFetch(ip) {
  const lookup = (_host, opts, cb) => (opts?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4))
  return (url, { method = 'GET', headers = {}, body, signal } = {}) =>
    new Promise((resolve, reject) => {
      const req = request(url, { method, headers: body ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers, lookup, signal }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const buf = Buffer.concat(chunks)
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            json: async () => JSON.parse(buf.toString('utf8')),
            arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
          })
        })
        res.on('error', reject)
      })
      req.on('error', reject)
      if (body) req.write(body)
      req.end()
    })
}

export function createBotApi(token, { apiUrl = 'https://api.telegram.org', apiIp = null, fetchFn = apiIp ? pinnedFetch(apiIp) : fetch, log = console } = {}) {
  const base = `${apiUrl}/bot${token}`
  let me = null
  let stopper = null

  async function call(method, params = {}, { signal, timeoutMs = 15_000 } = {}) {
    const res = await fetchFn(`${base}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: signal ?? AbortSignal.timeout(timeoutMs),
    })
    const body = await res.json().catch(() => ({}))
    if (!body.ok) {
      const err = new Error(`Telegram ${method}: ${body.description ?? res.status}`)
      err.status = body.error_code ?? res.status
      throw err
    }
    return body.result
  }

  async function upload(method, fieldName, chatId, bytes, filename, extra, mime) {
    const boundary = `----qalam${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
    const parts = []
    const field = (name, value) => parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
    field('chat_id', String(chatId))
    for (const [k, v] of Object.entries(extra)) field(k, typeof v === 'string' ? v : JSON.stringify(v))
    const safeName = String(filename).replace(/["\r\n]/g, '_')
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${safeName}"\r\nContent-Type: ${mime}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`))
    const res = await fetchFn(`${base}/${method}`, {
      method: 'POST',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      body: Buffer.concat(parts),
      signal: AbortSignal.timeout(120_000),
    })
    const body = await res.json().catch(() => ({}))
    if (!body.ok) {
      const err = new Error(`Telegram ${method}: ${body.description ?? res.status}`)
      err.status = body.error_code ?? res.status
      throw err
    }
    return body.result
  }

  return {
    call,

    /** The bot's own profile (username for t.me links); cached after the first success. */
    async getMe() {
      me ??= await call('getMe')
      return me
    },

    /**
     * The user's current (first) profile photo as JPEG bytes, or null when they have none or
     * hide it from bots. Picks the largest size up to 640 px.
     */
    async profilePhoto(userId) {
      const { photos } = await call('getUserProfilePhotos', { user_id: Number(userId), limit: 1 })
      const sizes = photos?.[0]
      if (!sizes?.length) return null
      const best = [...sizes].sort((a, b) => b.width - a.width).find((p) => p.width <= 640) ?? sizes[0]
      const file = await call('getFile', { file_id: best.file_id })
      if (!file.file_path || file.file_size > 5_000_000) return null
      const res = await fetchFn(`${apiUrl}/file/bot${token}/${file.file_path}`, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) return null
      return Buffer.from(await res.arrayBuffer())
    },

    /** A file someone sent the bot, as bytes; null when it is over `maxBytes` (the Bot API serves up to 20 MB). */
    async download(fileId, maxBytes = 20_000_000) {
      const file = await call('getFile', { file_id: fileId })
      if (!file.file_path || (file.file_size ?? 0) > maxBytes) return null
      const res = await fetchFn(`${apiUrl}/file/bot${token}/${file.file_path}`, { signal: AbortSignal.timeout(60_000) })
      if (!res.ok) throw new Error(`Telegram file download: ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    },

    /** Sends `bytes` as a document named `filename` (multipart upload). */
    sendDocument: (chatId, bytes, filename, extra = {}, { mime = 'application/octet-stream' } = {}) => upload('sendDocument', 'document', chatId, bytes, filename, extra, mime),

    /** Sends `bytes` (JPEG / PNG / WEBP, up to 10 MB) as a photo (multipart upload). */
    sendPhoto: (chatId, bytes, filename, extra = {}, { mime = 'image/jpeg' } = {}) => upload('sendPhoto', 'photo', chatId, bytes, filename, extra, mime),

    sendMessage: (chatId, text, extra = {}) => call('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra }),

    /** Read updates until stop() and hand each one to onUpdate. Errors back off and retry. */
    startPolling(onUpdate, { allowedUpdates = ['message'] } = {}) {
      if (stopper) return
      const ctrl = new AbortController()
      stopper = ctrl
      ;(async () => {
        let offset = 0
        // getUpdates refuses to work while a webhook is set
        await call('deleteWebhook', { drop_pending_updates: false }).catch((err) => log.warn({ err }, 'telegram: deleteWebhook failed'))
        await this.getMe().then((b) => log.info(`telegram: @${b.username} polling`)).catch(() => {})
        let netFails = 0 // network drops in a row (long polls get reset now and then; only a streak is worth a warning)
        while (!ctrl.signal.aborted) {
          try {
            const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: allowedUpdates }, { signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(35_000)]) })
            netFails = 0
            for (const u of updates) {
              offset = u.update_id + 1
              try {
                await onUpdate(u)
              } catch (err) {
                log.error({ err }, 'telegram: update handler failed')
              }
            }
          } catch (err) {
            if (ctrl.signal.aborted) break
            const network = !err.status && err.name !== 'TimeoutError'
            netFails = network ? netFails + 1 : 0
            const wait = err.status === 409 ? 10_000 : network && netFails === 1 ? 1_000 : 3_000
            if (err.status === 409) log.warn('telegram: another process is polling this bot — retrying in 10 s')
            else if (network && netFails < 3) log.debug?.({ err }, 'telegram: getUpdates connection dropped, retrying')
            else if (err.name !== 'TimeoutError') log.warn({ err, inARow: netFails || undefined }, 'telegram: getUpdates failed')
            await new Promise((r) => setTimeout(r, wait).unref?.())
          }
        }
      })()
    },

    stopPolling() {
      stopper?.abort()
      stopper = null
    },
  }
}
