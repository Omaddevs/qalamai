// Telegram Mini App sign-in: the app inside Telegram hands its `initData` string to the API, which
// checks Telegram's signature with the bot token (core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * The Telegram user `initData` was signed for, or null when the signature is wrong, the data is
 * older than `maxAgeSec`, or it has no user.
 * @returns {{ id: string, firstName: string, lastName: string, username: string|null, languageCode: string|null, startParam: string|null } | null}
 */
export function verifyInitData(initData, botToken, { maxAgeSec = 24 * 3600, now = Date.now() } = {}) {
  if (!initData || typeof initData !== 'string' || initData.length > 8192 || !botToken) return null
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null
  params.delete('hash')
  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const want = createHmac('sha256', secret).update(check).digest()
  if (!timingSafeEqual(want, Buffer.from(hash, 'hex'))) return null

  const authDate = Number(params.get('auth_date'))
  if (!authDate || now / 1000 - authDate > maxAgeSec) return null
  let u
  try {
    u = JSON.parse(params.get('user') ?? 'null')
  } catch {
    return null
  }
  if (!u?.id) return null
  return {
    id: String(u.id),
    firstName: String(u.first_name ?? ''),
    lastName: String(u.last_name ?? ''),
    username: u.username ? String(u.username).slice(0, 64) : null,
    languageCode: u.language_code ? String(u.language_code) : null,
    startParam: params.get('start_param'),
  }
}

/** Signs `fields` the way Telegram does — for tests. */
export function signInitData(fields, botToken) {
  const params = new URLSearchParams(fields)
  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest()
  params.set('hash', createHmac('sha256', secret).update(check).digest('hex'))
  return params.toString()
}
