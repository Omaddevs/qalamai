// Web Push: the browser's key, subscribing, and a notice delivered to the push service encrypted the way
// browsers expect (RFC 8291, checked here by decrypting it with the browser's own key) and signed (VAPID).
// A dead subscription (410) is removed; signing out (unsubscribe) stops it.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from 'node:crypto'
import { client, startServer } from './helpers.js'
import { encrypt } from '../src/lib/webpush.js'
import { pushWords } from '../src/modules/push/service.js'

let srv
let pushSrv
const received = []
let answer = 201
before(async () => {
  srv = await startServer()
  // a stand-in for FCM / Mozilla / Apple: records what it gets
  pushSrv = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) })
      res.statusCode = answer
      res.end()
    })
  })
  await new Promise((r) => pushSrv.listen(0, '127.0.0.1', r))
})
after(() => (srv?.close(), pushSrv?.close()))

const hmac = (k, d) => createHmac('sha256', k).update(d).digest()

/** A browser's side of a subscription: its key pair and auth secret. */
function browser() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return { ecdh, auth, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } }
}

/** What the browser does with a push body (RFC 8291). */
function decrypt(body, b) {
  const salt = body.subarray(0, 16)
  const idlen = body[20]
  const asPublic = body.subarray(21, 21 + idlen)
  const data = body.subarray(21 + idlen)
  const secret = b.ecdh.computeSecret(asPublic)
  const ikm = hmac(hmac(b.auth, secret), Buffer.concat([Buffer.from('WebPush: info\0'), b.ecdh.getPublicKey(), asPublic, Buffer.from([1])]))
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12)
  const d = createDecipheriv('aes-128-gcm', cek, nonce)
  d.setAuthTag(data.subarray(data.length - 16))
  const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()])
  assert.equal(plain[plain.length - 1], 2)
  return JSON.parse(plain.subarray(0, -1).toString())
}

const registered = async () => {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `p${Math.random().toString(36).slice(2, 10)}@test.uz`
  assert.equal((await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Aziz' } })).status, 200)
  return { c, me: (await c.req('GET', '/api/v1/me')).body }
}

const waitFor = async (pred, ms = 3000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const hit = received.find(pred)
    if (hit) return hit
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error('no push arrived')
}

test('encryption round-trips with the browser key', () => {
  const b = browser()
  assert.deepEqual(decrypt(encrypt(JSON.stringify({ a: 'Salom 👋' }), b.keys), b), { a: 'Salom 👋' })
})

test('the public key is a P-256 point and stays the same', async () => {
  const c = client(srv.base)
  const a = (await c.req('GET', '/api/v1/push/key')).body.key
  const b = (await c.req('GET', '/api/v1/push/key')).body.key
  assert.equal(a, b)
  assert.equal(Buffer.from(a, 'base64url').length, 65)
})

test('subscribing needs an account and a real https push address', async () => {
  const anon = client(srv.base)
  const b = browser()
  assert.equal((await anon.req('POST', '/api/v1/push/subscribe', { json: { endpoint: 'https://fcm.googleapis.com/fcm/send/x1', keys: b.keys } })).status, 401)
  const { c } = await registered()
  assert.equal((await c.req('POST', '/api/v1/push/subscribe', { json: { endpoint: 'http://evil.test/x', keys: b.keys } })).status, 400)
  assert.equal((await c.req('POST', '/api/v1/push/subscribe', { json: { endpoint: 'https://fcm.googleapis.com/fcm/send/x1', keys: b.keys, lang: 'ru' } })).status, 204)
  assert.equal((await c.req('POST', '/api/v1/push/unsubscribe', { json: { endpoint: 'https://fcm.googleapis.com/fcm/send/x1' } })).status, 204)
})

test('a notice reaches the push service encrypted, signed, in the account’s language; 410 removes it', async () => {
  const { me } = await registered()
  const b = browser()
  const endpoint = `http://127.0.0.1:${pushSrv.address().port}/send/${me.id}`
  await srv.app.ctx.push.subscribe(me.id, { endpoint, keys: b.keys }, { lang: 'uz' })

  await srv.app.ctx.notifier.send(me.id, 'payment.rejected', { coins: 100, amount: 10000, reason: 'Çekdagi summa mos emas' })
  const got = await waitFor((r) => r.path === `/send/${me.id}`)
  assert.equal(got.headers['content-encoding'], 'aes128gcm')
  assert.equal(got.headers.urgency, 'high')
  const n = decrypt(got.body, b)
  assert.equal(n.kind, 'payment.rejected')
  assert.match(n.body, /Çekdagi summa mos emas/)
  assert.ok(n.title)

  // VAPID: a JWT for this push service's origin, signed by the key the browser subscribed with
  const [, t, k] = got.headers.authorization.match(/^vapid t=([^,]+), k=(.+)$/)
  const [h, p, s] = t.split('.')
  const claims = JSON.parse(Buffer.from(p, 'base64url'))
  assert.equal(claims.aud, `http://127.0.0.1:${pushSrv.address().port}`)
  assert.ok(claims.exp > Date.now() / 1000)
  const raw = Buffer.from(k, 'base64url')
  const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' })
  assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')))
  assert.equal(k, (await client(srv.base).req('GET', '/api/v1/push/key')).body.key)

  // the push service says the subscription is gone: it is removed, and nothing more is sent to it
  answer = 410
  received.length = 0
  await srv.app.ctx.notifier.send(me.id, 'coins.grant', { coins: 5, balance: 45 })
  await waitFor((r) => r.path === `/send/${me.id}`)
  answer = 201
  await new Promise((r) => setTimeout(r, 100))
  received.length = 0
  await srv.app.ctx.notifier.send(me.id, 'coins.grant', { coins: 5, balance: 50 })
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(received.length, 0)
})

test('announcements go to every subscribed browser; the words follow the language', async () => {
  const a = await registered()
  const b = browser()
  const endpoint = `http://127.0.0.1:${pushSrv.address().port}/all/${a.me.id}`
  await srv.app.ctx.push.subscribe(a.me.id, { endpoint, keys: b.keys }, { lang: 'ru' })
  await srv.app.ctx.notifier.announce({ title: 'Yangilik', body: 'Yangi şablonlar' })
  const n = decrypt((await waitFor((r) => r.path === `/all/${a.me.id}`)).body, b)
  assert.equal(n.kind, 'announce')
  assert.equal(n.title, 'Yangilik')
  assert.equal(n.body, 'Yangi şablonlar')

  assert.match(pushWords({ kind: 'coins.purchase', data: { payment: 'p', coins: 150, balance: 190 } }, 'ru').title, /подтверждён/)
  assert.match(pushWords({ kind: 'coins.purchase', data: { payment: 'p', coins: 150, balance: 190 } }, 'uz').body, /150/)
  assert.equal(pushWords({ kind: 'welcome', data: {} }, 'uz'), null)
})
