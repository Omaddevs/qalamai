// Web Push without a library: RFC 8291 (message encryption, aes128gcm) + RFC 8292 (VAPID).
// Only node:crypto — the browser's push service (FCM for Chrome/Android, Mozilla, Apple) receives
// an encrypted body it cannot read and wakes our service worker (public/sw.js) with it.
import { createCipheriv, createECDH, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto'

const b64u = (buf) => Buffer.from(buf).toString('base64url')
const unb64u = (s) => Buffer.from(String(s), 'base64url')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()

/** A new VAPID key pair: { publicKey (65-byte uncompressed point, base64url), privateKey (JWK d, x, y) }. */
export function generateVapidKeys() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = privateKey.export({ format: 'jwk' })
  return { publicKey: b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)])), privateKey: { d: jwk.d, x: jwk.x, y: jwk.y } }
}

/** The VAPID Authorization header for one push service origin (valid 12 h). */
export function vapidHeader({ publicKey, privateKey, subject }, endpoint) {
  const aud = new URL(endpoint).origin
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }))
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', ...privateKey }, format: 'jwk' })
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${publicKey}`
}

/**
 * Encrypts `payload` for one subscription (RFC 8291, single aes128gcm record).
 * `keys` = { p256dh, auth } as the browser gave them (base64url). → Buffer body.
 */
export function encrypt(payload, keys, { salt = randomBytes(16), ecdh } = {}) {
  const uaPublic = unb64u(keys.p256dh)
  const authSecret = unb64u(keys.auth)
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('bad subscription keys')
  // a fresh sender key for every message (tests pass a fixed one)
  if (!ecdh) {
    ecdh = createECDH('prime256v1')
    ecdh.generateKeys()
  }
  const asPublic = ecdh.getPublicKey()
  const secret = ecdh.computeSecret(uaPublic)
  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0x00 || ua_public || as_public, 32)
  const prkKey = hmac(authSecret, secret)
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]))
  // CEK and NONCE from HKDF(salt, IKM)
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16)
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12)
  const plain = Buffer.concat([Buffer.from(payload), Buffer.from([2])]) // 0x02: the last (only) record, no padding
  const rs = 4096
  if (plain.length + 16 > rs) throw new Error('push payload too large')
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()])
  const header = Buffer.alloc(16 + 4 + 1)
  salt.copy(header, 0)
  header.writeUInt32BE(rs, 16)
  header.writeUInt8(asPublic.length, 20)
  return Buffer.concat([header, asPublic, body])
}

/**
 * Sends one push. → { ok, gone, status }: `gone` (404/410) means the subscription is dead and should be
 * deleted. Never throws for an HTTP answer; a network failure rejects.
 */
export async function sendPush(sub, payload, vapid, { ttl = 24 * 3600, urgency = 'high', topic, fetchImpl = fetch, timeoutMs = 15_000 } = {}) {
  const body = encrypt(typeof payload === 'string' ? payload : JSON.stringify(payload), sub)
  const headers = {
    TTL: String(ttl),
    Urgency: urgency,
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    Authorization: vapidHeader(vapid, sub.endpoint),
  }
  // a topic replaces an undelivered push with the same topic (≤ 32 URL-safe characters)
  if (topic) headers.Topic = String(topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetchImpl(sub.endpoint, { method: 'POST', headers, body, signal: ctrl.signal })
    await res.arrayBuffer().catch(() => null)
    return { ok: res.status >= 200 && res.status < 300, gone: res.status === 404 || res.status === 410, status: res.status }
  } finally {
    clearTimeout(timer)
  }
}
