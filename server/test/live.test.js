// Live events: an open tab hears about its own new notices (a credited card payment with the coins,
// a rejection with the reason), payment status changes and announcements — and nobody else's.
// Also: the sign-up gift is the small SIGNUP_BONUS.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, startServer } from './helpers.js'
import { SIGNUP_BONUS } from '../../shared/coins.js'

let srv
before(async () => {
  srv = await startServer()
})
after(() => srv?.close())

const registered = async () => {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `u${Math.random().toString(36).slice(2, 10)}@test.uz`
  assert.equal((await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Aziz' } })).status, 200)
  const me = (await c.req('GET', '/api/v1/me')).body
  return { c, me }
}

/** Opens the stream; `next(pred)` resolves with the first event matching pred. */
async function open(c) {
  const ctrl = new AbortController()
  const res = await fetch(`${srv.base}/api/v1/notifications/stream`, { headers: { authorization: `Bearer ${c.token}` }, signal: ctrl.signal })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/event-stream/)
  assert.equal(res.headers.get('x-accel-buffering'), 'no')
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  const events = []
  const waiters = []
  let buf = ''
  ;(async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i)
          buf = buf.slice(i + 2)
          const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n')
          if (!data) continue
          const ev = JSON.parse(data)
          events.push(ev)
          for (const w of [...waiters]) if (w.pred(ev)) (waiters.splice(waiters.indexOf(w), 1), w.resolve(ev))
        }
      }
    } catch {
      /* aborted */
    }
  })()
  const next = (pred, ms = 3000) =>
    new Promise((resolve, reject) => {
      const hit = events.find(pred)
      if (hit) return resolve(hit)
      const t = setTimeout(() => reject(new Error('no event')), ms)
      waiters.push({ pred, resolve: (ev) => (clearTimeout(t), resolve(ev)) })
    })
  return { next, events, close: () => ctrl.abort() }
}

test('the sign-up gift is SIGNUP_BONUS (40) coins', async () => {
  assert.equal(SIGNUP_BONUS, 40)
  const { me } = await registered()
  assert.equal(me.coins, 40)
})

test('signed-out: no stream', async () => {
  const res = await fetch(`${srv.base}/api/v1/notifications/stream`)
  assert.equal(res.status, 401)
})

test('an approved card payment reaches the open tab with the coins and the new balance', async () => {
  const { c, me } = await registered()
  const s = await open(c)
  await s.next((e) => e.type === 'hello')
  await srv.app.ctx.coins.credit(me.id, 150, { item: 'custom', ref: 'pay:live1', meta: { payment: 'pay_live1', amount: 15000 } })
  const ev = await s.next((e) => e.type === 'notification')
  assert.equal(ev.notification.kind, 'coins.purchase')
  assert.deepEqual(ev.notification.data, { coins: 150, balance: 190, payment: 'pay_live1' })
  s.close()
})

test('a rejection carries the reason; payment changes and announcements arrive; others hear nothing', async () => {
  const a = await registered()
  const b = await registered()
  const sa = await open(a.c)
  const sb = await open(b.c)
  await sa.next((e) => e.type === 'hello')
  await sb.next((e) => e.type === 'hello')
  const { notifier, payReview } = srv.app.ctx
  await notifier.send(a.me.id, 'payment.rejected', { coins: 100, amount: 10000, reason: 'Çekdagi summa mos emas' })
  const rej = await sa.next((e) => e.type === 'notification' && e.notification.kind === 'payment.rejected')
  assert.equal(rej.notification.data.reason, 'Çekdagi summa mos emas')

  payReview.changed({ id: 'pay_x', userId: a.me.id, status: 'rejected', coins: 100, reason: 'Çekdagi summa mos emas' }, { via: 'web' })
  const pay = await sa.next((e) => e.type === 'payment')
  assert.deepEqual(pay.payment, { id: 'pay_x', status: 'rejected', coins: 100, reason: 'Çekdagi summa mos emas' })

  await notifier.announce({ title: 'Yangilik', body: 'Yangi şablonlar' })
  assert.equal((await sa.next((e) => e.notification?.kind === 'announce')).notification.title, 'Yangilik')
  assert.equal((await sb.next((e) => e.notification?.kind === 'announce')).notification.title, 'Yangilik')
  assert.ok(!sb.events.some((e) => e.notification?.kind === 'payment.rejected' || e.type === 'payment'), 'b never sees a’s events')
  sa.close()
  sb.close()
})
