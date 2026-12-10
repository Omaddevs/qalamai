// The AI receipt check: the reading is compared with the order (the exact sum with the buyer's own
// tail, our card, a fresh date, a receipt nobody sent before); a fully green one is approved within
// the team's limits — less than ordered → the coins that sum buys — and everything else waits for an
// admin with the mismatches shown. The model is replaced by a fake: no paid API call is made.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, before, test } from 'node:test'
import { client, samplePng, startServer } from './helpers.js'
import { SIGNUP_BONUS, coinsForSom, packForCoins, priceFor } from '../../shared/coins.js'
import { CHECK_DEFAULTS, autoDecision, cardParts, cleanReading, evaluate, nameFits, payTail, receiptTime } from '../src/modules/payments/check.js'

/* ───────── pure parts ───────── */

test('coinsForSom: what a sum buys at the site prices', () => {
  assert.equal(coinsForSom(priceFor(1000)), 1000)
  assert.equal(coinsForSom(priceFor(300)), 300, 'exactly a pack')
  assert.equal(coinsForSom(35_000), 301)
  assert.equal(priceFor(301) <= 35_000 && priceFor(302) > 35_000, true)
  assert.equal(coinsForSom(3000), 23)
  assert.equal(coinsForSom(2000), 15, 'below the smallest purchase: the dearest per-coin price')
  assert.equal(coinsForSom(50), 0)
  assert.equal(coinsForSom(0), 0)
  assert.equal(coinsForSom('x'), 0)
  // a promo discount: the paid sum counts as the price before it
  assert.ok(coinsForSom(31_000, 10) > coinsForSom(31_000))
  assert.equal(packForCoins(300), 'c300')
  assert.equal(packForCoins(301), null)
})

test('names, cards and times as receipts print them', () => {
  assert.equal(nameFits('QALAM A.', 'Qalam AI'), true)
  assert.equal(nameFits('ОМАДБЕК Х.', 'Omadbek Xasanov'), true, 'Cyrillic receipt, Latin holder')
  assert.equal(nameFits('O*****K X.', 'Omadbek Xasanov'), true, 'masked')
  assert.equal(nameFits("O'TKIR S.", 'Otkir Sobirov'), true)
  assert.equal(nameFits('Şaxzod', 'SHAXZOD'), true)
  assert.equal(nameFits('ALIYEV VALI', 'Qalam AI'), false)
  assert.equal(nameFits(null, 'Qalam AI'), null)
  assert.deepEqual(cardParts('9860 **** **** 9012'), { last4: '9012', first: '9860' })
  assert.deepEqual(cardParts('•• 9012'), { last4: '9012', first: null })
  assert.deepEqual(cardParts('986012******9012'), { last4: '9012', first: '986012' })
  assert.deepEqual(cardParts(null), { last4: null, first: null })
  assert.equal(receiptTime('2026-12-09 14:32').toISOString(), '2026-12-09T09:32:00.000Z', 'Tashkent time')
  assert.equal(receiptTime('09.12.2026'), null)
  const t = payTail('usr_1', 's')
  assert.ok(t >= 1 && t <= 99)
  assert.equal(payTail('usr_1', 's'), t, 'the same for one account')
})

const card = { number: '9860123456789012', holder: 'QALAM AI' }
const order = (o = {}) => ({ id: 'pay_x', coins: 1000, amount: 99_000, payAmount: 99_037, discount: 0, card, createdAt: '2026-12-09T09:40:00Z', ...o })
const reading = (r = {}) =>
  cleanReading({ is_receipt: true, status: 'success', amount: 99_037, recipient_card: '9860 **** **** 9012', recipient_name: 'QALAM A.', paid_at: '2026-12-09 14:35', transaction_id: 'TX-1234567', tampering: [], confidence: 0.97, ...r })
const lv = (res, k) => res.flags.find((f) => f.k === k)?.level

test('evaluate: exact, enough, partial and every red flag', () => {
  let r = evaluate({ o: order(), reading: reading(), cards: [card] })
  assert.equal(r.verdict, 'exact')
  assert.equal(r.coins, 1000)
  assert.ok(r.flags.every((f) => f.level === 'ok'), JSON.stringify(r.flags))

  r = evaluate({ o: order(), reading: reading({ amount: 99_000 }) })
  assert.equal(r.verdict, 'enough')
  assert.equal(lv(r, 'amount'), 'warn', 'paid without the tail')

  r = evaluate({ o: order(), reading: reading({ amount: '35 000' }) })
  assert.equal(r.verdict, 'partial')
  assert.equal(r.paid, 35_000)
  assert.equal(r.coins, 301)
  assert.equal(lv(r, 'amount'), 'bad')

  assert.equal(lv(evaluate({ o: order(), reading: reading({ recipient_card: '8600 **** **** 1111' }) }), 'card'), 'bad', 'not our card')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ recipient_card: '8600 **** **** 1111' }), cards: [card, { number: '8600000000001111' }] }), 'card'), 'warn', 'our other card')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ recipient_card: '5614 **** **** 9012' }) }), 'card'), 'bad', 'same last digits, another bank')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ recipient_card: null }) }), 'card'), 'warn')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ recipient_name: 'BOSHQA ODAM' }) }), 'name'), 'warn')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ paid_at: '2026-12-09 18:00' }) }), 'date'), 'bad', 'after the order was sent')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ paid_at: '2026-11-20 10:00' }) }), 'date'), 'bad', 'an old receipt')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ paid_at: '2026-12-07 10:00' }) }), 'date'), 'warn')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ status: 'failed' }) }), 'status'), 'bad')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ status: 'pending' }) }), 'status'), 'bad')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ tampering: ['the 9 is a different font'] }) }), 'edit'), 'bad')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ confidence: 0.4 }) }), 'confidence'), 'warn')
  assert.equal(lv(evaluate({ o: order(), reading: reading({ is_receipt: false }) }), 'receipt'), 'bad')
  assert.equal(lv(evaluate({ o: order(), reading: reading(), dupes: { hash: [{ id: 'pay_old123456', status: 'approved' }] } }), 'dupe'), 'bad')
  assert.equal(lv(evaluate({ o: order(), reading: reading(), dupes: { tx: [{ id: 'pay_old123456', status: 'rejected' }] } }), 'dupe'), 'bad')
  r = evaluate({ o: order(), reading: reading({ amount: null }) })
  assert.equal(r.verdict, 'unread')
})

test('autoDecision: only fully green, within the limits', () => {
  const s = { ...CHECK_DEFAULTS, autoMax: 100_000 }
  const calm = { blocked: false, badBefore: 0, userToday: 0, dayTotal: 0 }
  const ok = (rd, st = calm, set = s, o = order()) => autoDecision({ settings: set, check: evaluate({ o, reading: reading(rd) }), stats: st })
  assert.equal(ok({}).ok, true)
  assert.equal(ok({}, calm, { ...s, auto: false }).ok, false)
  assert.equal(ok({ amount: 99_000 }).ok, false, 'no tail → an admin')
  assert.equal(ok({ amount: 35_000 }).ok, true, 'partial, everything else green')
  assert.equal(ok({ amount: 35_000 }, calm, { ...s, partial: false }).ok, false)
  assert.equal(ok({ amount: 35_000, recipient_card: '8600 **** **** 1111' }).ok, false)
  assert.equal(ok({ recipient_name: 'BOSHQA ODAM' }).ok, false)
  assert.equal(ok({ recipient_card: null }).ok, false)
  assert.equal(ok({ paid_at: null }).ok, false)
  assert.equal(ok({ status: 'unknown' }).ok, false)
  assert.equal(ok({ confidence: 0.5 }).ok, false)
  assert.match(ok({}, calm, { ...s, autoMax: 50_000 }).why.join(), /çegaradan/)
  assert.equal(ok({}, { ...calm, userToday: 2 }).ok, false)
  assert.equal(ok({}, { ...calm, dayTotal: 250_000 }).ok, false)
  assert.equal(ok({}, { ...calm, badBefore: 1 }).ok, false)
  assert.equal(ok({}, { ...calm, blocked: true }).ok, false)
  assert.equal(ok({ amount: 40 }, calm, s, order()).ok, false, 'a sum that buys nothing')
})

/* ───────── with the server ───────── */

let srv
let reads = 0
let next = null // what the fake model "reads" from the next receipt
before(async () => {
  process.env.ADMIN_PASSWORD = 'Chek-tekshir-1'
  srv = await startServer()
  srv.app.ctx.payCheck.useReader(async (file) => {
    reads++
    assert.ok(file.bytes.length > 50)
    if (next instanceof Error) throw next
    return { reading: cleanReading(typeof next === 'function' ? next() : next), model: 'claude-haiku-5-5' }
  })
})
after(() => srv.close())

function adminClient() {
  let cookie = null
  return async (method, path, json) => {
    const headers = {}
    if (cookie) headers.cookie = cookie
    if (json !== undefined) headers['content-type'] = 'application/json'
    const res = await fetch(srv.base + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : undefined })
    for (const s of res.headers.getSetCookie()) if (s.startsWith('qalam_adm=')) cookie = s.split(';')[0]
    return { status: res.status, body: await res.json().catch(() => null) }
  }
}
let a
let png
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error('timed out')
}

async function buyer() {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login: `k${Math.random().toString(36).slice(2, 10)}@test.uz`, password: 'parol12345', name: 'Xaridor' } })
  const { tail } = (await c.req('GET', '/api/v1/payments/methods')).body
  return { c, user: r.body.user, tail }
}
/** Sends an order with a receipt of its own (different bytes each time, unless `bytes` is given) and waits for the check. */
async function pay(b, fields, { bytes } = {}) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v))
  form.append('receipt', new Blob([bytes ?? Buffer.concat([png, randomBytes(16)])], { type: 'image/png' }), 'chek.png')
  const r = await b.c.req('POST', '/api/v1/payments/orders', { form })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  const id = r.body.order.id
  const item = await until(async () => (await a('GET', `/api/v1/admin/payments?status=all&q=${id}`)).body.items.find((x) => x.id === id && x.check))
  return { id, order: r.body.order, item }
}
const now = () => {
  const t = new Date(Date.now() + 5 * 3600_000 - 3 * 60_000)
  return t.toISOString().slice(0, 16).replace('T', ' ')
}
const good = (amount, extra = {}) => ({ is_receipt: true, status: 'success', amount, recipient_card: '9860 **** **** 9012', recipient_name: 'QALAM A.', paid_at: now(), transaction_id: `TX${randomBytes(5).toString('hex')}`, tampering: [], confidence: 0.96, ...extra })
const coinsOf = async (b) => (await b.c.req('GET', '/api/v1/me')).body.coins

test('setup: our card', async () => {
  a = adminClient()
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Chek-tekshir-1' })).status, 200)
  await a('PUT', '/api/v1/admin/payment-cards', { humo: { number: '9860 1234 5678 9012', holder: 'Qalam AI', enabled: true } })
  png = await samplePng()
  const s = await a('GET', '/api/v1/admin/payment-check')
  assert.deepEqual(s.body.settings, CHECK_DEFAULTS)
  assert.equal(s.body.ai, true)
})

test('the buyer is asked for the price plus their own tail', async () => {
  const b = await buyer()
  assert.ok(b.tail >= 1 && b.tail <= 99)
  next = good(priceFor(150) + b.tail)
  const { order } = await pay(b, { coins: 150, method: 'humo' })
  assert.equal(order.amount, priceFor(150))
  assert.equal(order.payAmount, priceFor(150) + b.tail)
})

test('an exactly matching receipt is approved by the AI at once; the admins can undo it', async () => {
  const b = await buyer()
  next = good(priceFor(300) + b.tail)
  const { id, item } = await pay(b, { pack: 'c300', method: 'humo' })
  assert.equal(item.check.state, 'done')
  assert.equal(item.check.verdict, 'exact')
  assert.equal(item.check.auto.ok, true)
  const done = await until(async () => (await a('GET', `/api/v1/admin/payments?status=approved&q=${id}`)).body.items[0])
  assert.equal(done.decidedBy, 'auto')
  assert.equal(done.paid, priceFor(300) + b.tail)
  assert.equal(await coinsOf(b), SIGNUP_BONUS + 300)
  const me = (await b.c.req('GET', '/api/v1/me')).body
  assert.equal(me.premium, true)
  const notes = (await b.c.req('GET', '/api/v1/notifications')).body
  const n = (notes.items ?? notes.notifications).find((x) => x.kind === 'coins.purchase')
  assert.equal(n.data.payment, id)
  assert.equal(n.data.paid, undefined, 'a full payment says nothing about a part')

  const st = (await a('GET', '/api/v1/admin/payment-check')).body
  assert.ok(st.today.n >= 1)

  // undo: the coins go back
  const undo = await a('POST', `/api/v1/admin/payments/${id}/cancel`, { reason: 'Pul tuşmagan' })
  assert.equal(undo.status, 200, JSON.stringify(undo.body))
  assert.equal(undo.body.revertedCoins, 300)
  assert.equal(await coinsOf(b), SIGNUP_BONUS)
})

test('35 000 söm for the 99 000 pack: the coins 35 000 buys, no Max tier, the buyer is told', async () => {
  const b = await buyer()
  next = good(35_000)
  const { id, item } = await pay(b, { pack: 'c1000', method: 'humo' })
  assert.equal(item.check.verdict, 'partial')
  assert.equal(item.check.coins, 301)
  const done = await until(async () => (await a('GET', `/api/v1/admin/payments?status=approved&q=${id}`)).body.items[0])
  assert.equal(done.coins, 301)
  assert.equal(done.amount, 35_000)
  assert.equal(done.pack, null)
  assert.deepEqual({ coins: done.ordered.coins, amount: done.ordered.amount, pack: done.ordered.pack }, { coins: 1000, amount: 99_000, pack: 'c1000' })
  assert.equal(await coinsOf(b), SIGNUP_BONUS + 301)
  assert.equal((await b.c.req('GET', '/api/v1/me')).body.tier, null, 'not the Max tier (301 coins is no pack)')
  const notes = (await b.c.req('GET', '/api/v1/notifications')).body
  const n = (notes.items ?? notes.notifications).find((x) => x.kind === 'coins.purchase')
  assert.equal(n.data.coins, 301)
  assert.equal(n.data.paid, 35_000)
  assert.equal(n.data.expected, 99_000 + b.tail)
  assert.equal(n.data.ordered, 1000)
  // the buyer's list shows what was credited and what was ordered
  const mine = (await b.c.req('GET', '/api/v1/payments/orders')).body.orders.find((o) => o.id === id)
  assert.equal(mine.coins, 301)
  assert.equal(mine.ordered.coins, 1000)
})

test('another card, a reused receipt, too big a sum, a failed read: all wait for an admin', async () => {
  const b = await buyer()
  next = good(priceFor(100) + b.tail, { recipient_card: '8600 **** **** 4444', recipient_name: 'ALIYEV VALI' })
  const wrong = await pay(b, { pack: 'c100', method: 'humo' })
  assert.equal(wrong.item.status, 'pending')
  assert.equal(wrong.item.check.auto.ok, false)
  assert.equal(wrong.item.check.flags.find((f) => f.k === 'card').level, 'bad')

  // the same receipt file again (another account) → red
  const b2 = await buyer()
  const bytes = Buffer.concat([png, randomBytes(8)])
  next = good(priceFor(100) + b2.tail)
  const first = await pay(b2, { pack: 'c100', method: 'humo' }, { bytes })
  await until(async () => (await a('GET', `/api/v1/admin/payments?status=approved&q=${first.id}`)).body.items[0])
  const b3 = await buyer()
  next = good(priceFor(100) + b3.tail)
  const again = await pay(b3, { pack: 'c100', method: 'humo' }, { bytes })
  assert.equal(again.item.status, 'pending')
  assert.equal(again.item.check.flags.find((f) => f.k === 'dupe').level, 'bad')

  // the same transaction number in a different file → red
  const b4 = await buyer()
  next = good(priceFor(100) + b4.tail, { transaction_id: 'SAME-TX-0001' })
  await pay(b4, { pack: 'c100', method: 'humo' })
  const b5 = await buyer()
  next = good(priceFor(100) + b5.tail, { transaction_id: 'same tx 0001' })
  const tx = await pay(b5, { pack: 'c100', method: 'humo' })
  assert.equal(tx.item.check.flags.find((f) => f.k === 'dupe').level, 'bad')

  // above the auto limit: green, but an admin approves
  const b6 = await buyer()
  next = good(priceFor(1000) + b6.tail)
  const big = await pay(b6, { pack: 'c1000', method: 'humo' })
  assert.equal(big.item.check.verdict, 'exact')
  assert.equal(big.item.status, 'pending')
  assert.match(big.item.check.auto.why.join(), /çegaradan/)

  // the model fails → the admins see that it was not read
  const b7 = await buyer()
  next = new Error('overloaded')
  const err = await pay(b7, { pack: 'c100', method: 'humo' })
  assert.equal(err.item.check.state, 'error')
  assert.equal(err.item.status, 'pending')

  // recheck reads again but never approves by itself
  next = good(priceFor(100) + b7.tail)
  const re = await a('POST', `/api/v1/admin/payments/${err.id}/recheck`)
  assert.equal(re.status, 200)
  assert.equal(re.body.check.verdict, 'exact')
  assert.equal(re.body.check.auto.ok, false)
  assert.equal((await a('GET', `/api/v1/admin/payments?status=pending&q=${err.id}`)).body.items.length, 1)
})

test('the admin approves with the sum that arrived; too little for a coin is refused', async () => {
  const b = await buyer()
  next = good(20_000, { recipient_card: null })
  const { id, item } = await pay(b, { pack: 'c1000', method: 'humo' })
  assert.equal(item.status, 'pending')
  assert.equal((await a('POST', `/api/v1/admin/payments/${id}/approve`, { paid: 40 })).body.error.code, 'PAID_TOO_LOW')
  assert.equal((await a('POST', `/api/v1/admin/payments/${id}/approve`, { paid: 'x' })).status, 400)
  const ok = await a('POST', `/api/v1/admin/payments/${id}/approve`, { paid: 20_000 })
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  assert.equal(ok.body.partial, true)
  assert.equal(ok.body.coins, coinsForSom(20_000))
  assert.equal(ok.body.decidedBy, 'web')
  assert.equal(await coinsOf(b), SIGNUP_BONUS + coinsForSom(20_000))
  // the full sum typed → the whole order
  const b2 = await buyer()
  next = good(1, { recipient_card: null })
  const two = await pay(b2, { pack: 'c300', method: 'humo' })
  const full = await a('POST', `/api/v1/admin/payments/${two.id}/approve`, { paid: priceFor(300) + b2.tail })
  assert.equal(full.body.partial, false)
  assert.equal(full.body.coins, 300)
})

test('settings: auto-approval off, AI off, limits; a refused account is not auto-approved', async () => {
  const bad = await a('PUT', '/api/v1/admin/payment-check', { autoMax: -5 })
  assert.equal(bad.status, 400)
  let s = await a('PUT', '/api/v1/admin/payment-check', { auto: false, autoMax: 80_000 })
  assert.equal(s.body.settings.auto, false)
  assert.equal(s.body.settings.autoMax, 80_000)
  const b = await buyer()
  next = good(priceFor(100) + b.tail)
  const off = await pay(b, { pack: 'c100', method: 'humo' })
  assert.equal(off.item.status, 'pending')
  assert.match(off.item.check.auto.why.join(), /öçirilgan/)

  s = await a('PUT', '/api/v1/admin/payment-check', { auto: true, ai: false })
  const before = reads
  const form = new FormData()
  form.append('pack', 'c100')
  form.append('method', 'humo')
  form.append('receipt', new Blob([Buffer.concat([png, randomBytes(9)])], { type: 'image/png' }), 'chek.png')
  const r = await b.c.req('POST', '/api/v1/payments/orders', { form })
  assert.equal(r.status, 201)
  await new Promise((res) => setTimeout(res, 150))
  assert.equal(reads, before, 'the AI is not asked')
  const item = (await a('GET', `/api/v1/admin/payments?status=all&q=${r.body.order.id}`)).body.items[0]
  assert.equal(item.check, null)
  assert.equal(item.status, 'pending')
  await a('PUT', '/api/v1/admin/payment-check', { ai: true })

  // a buyer with a rejected payment this month waits for an admin
  const r2 = await buyer()
  next = good(1, { recipient_card: null })
  const x = await pay(r2, { pack: 'c100', method: 'humo' })
  await a('POST', `/api/v1/admin/payments/${x.id}/reject`, { reason: 'Pul tuşmagan' })
  next = good(priceFor(100) + r2.tail)
  const y = await pay(r2, { pack: 'c100', method: 'humo' })
  assert.equal(y.item.status, 'pending')
  assert.match(y.item.check.auto.why.join(), /rad etilgan/)
})

test('switched off while the AI is reading: the receipt waits for an admin; switched on again: auto works', async () => {
  const s = await a('PUT', '/api/v1/admin/payment-check', { ai: true, auto: true, partial: true, autoMax: 50_000, perUserDay: 2, dayMax: 300_000 })
  assert.equal(s.body.settings.auto, true)
  const b = await buyer()
  // the admin flips the switch during the few seconds the model reads
  const { saveCheckSettings } = await import('../src/modules/payments/check.js')
  srv.app.ctx.payCheck.useReader(async () => {
    await saveCheckSettings(srv.app.ctx.db, { auto: false })
    return { reading: cleanReading(good(priceFor(100) + b.tail)), model: 'test' }
  })
  const off = await pay(b, { pack: 'c100', method: 'humo' })
  assert.equal(off.item.status, 'pending')
  assert.match(off.item.check.auto.why.join(), /avto-tasdiq öçirilgan/)
  assert.equal((await a('GET', '/api/v1/admin/payment-check')).body.settings.auto, false)

  // on again → the next exact receipt is approved by itself
  srv.app.ctx.payCheck.useReader(async () => ({ reading: cleanReading(good(priceFor(100) + b2.tail)), model: 'test' }))
  assert.equal((await a('PUT', '/api/v1/admin/payment-check', { auto: true })).body.settings.auto, true)
  const b2 = await buyer()
  const on = await pay(b2, { pack: 'c100', method: 'humo' })
  await until(async () => (await a('GET', `/api/v1/admin/payments?status=approved&q=${on.id}`)).body.items[0])

  // the AI switched off → nothing is read and nothing auto-approved, even with auto on
  await a('PUT', '/api/v1/admin/payment-check', { ai: false })
  const b3 = await buyer()
  const form = new FormData()
  form.append('pack', 'c100')
  form.append('method', 'humo')
  form.append('receipt', new Blob([Buffer.concat([png, randomBytes(9)])], { type: 'image/png' }), 'chek.png')
  const r = await b3.c.req('POST', '/api/v1/payments/orders', { form })
  await new Promise((res) => setTimeout(res, 150))
  assert.equal((await a('GET', `/api/v1/admin/payments?status=pending&q=${r.body.order.id}`)).body.items.length, 1)
  await a('PUT', '/api/v1/admin/payment-check', { ai: true })
})
