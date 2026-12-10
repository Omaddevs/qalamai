// Promokodlar: the admin makes a code for a partner; a user picks coins or a discount; payments of
// the accounts that came with the code are summed for the partner, and payouts are recorded.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, samplePng, startServer } from './helpers.js'
import { SIGNUP_BONUS, priceFor } from '../../shared/coins.js'
import { discountedPrice, partnerShare } from '../../shared/promoCodes.js'

let srv
before(async () => {
  process.env.ADMIN_PASSWORD = 'Boshlangich-123'
  srv = await startServer()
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

async function member(name = 'Xaridor') {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login: `k${Math.random().toString(36).slice(2, 10)}@test.uz`, password: 'parol12345', name } })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { c, user: r.body.user }
}

const order = async (c, fields, receipt) => {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v))
  form.append('receipt', new Blob([receipt], { type: 'image/png' }), 'chek.png')
  return c.req('POST', '/api/v1/payments/orders', { form })
}

test('promo codes: coins or discount, partner revenue and payouts', async () => {
  const a = adminClient()
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 200)
  await a('PUT', '/api/v1/admin/payment-cards', { humo: { number: '9860 1234 5678 9012', holder: 'Qalam AI', enabled: true } })
  const png = await samplePng()

  // the admin makes a code for a partner
  const bad = await a('POST', '/api/v1/admin/promocodes', { code: 'x', partner: 'Feruzbek' })
  assert.equal(bad.status, 400)
  const made = await a('POST', '/api/v1/admin/promocodes', { code: ' feruzbek ', partner: 'Feruzbek', coins: 30, discount: 20, commission: 25, maxUses: 3 })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.id
  assert.equal((await a('POST', '/api/v1/admin/promocodes', { code: 'FERUZBEK', partner: 'X' })).body.error.code, 'PROMO_CODE_TAKEN')

  // a guest cannot use it; an unknown code is not found
  const guest = client(srv.base)
  await guest.req('POST', '/api/v1/auth/guest')
  assert.equal((await guest.req('GET', '/api/v1/promocodes/check/FERUZBEK')).status, 403)

  // user 1 takes the coins
  const u1 = await member('Ali')
  assert.equal((await u1.c.req('GET', '/api/v1/promocodes/check/NOPE123')).body.error.code, 'PROMO_NOT_FOUND')
  const seen = await u1.c.req('GET', '/api/v1/promocodes/check/feruzbek')
  assert.deepEqual([seen.body.promo.coins, seen.body.promo.discount], [30, 20])
  const r1 = await u1.c.req('POST', '/api/v1/promocodes/redeem', { json: { code: 'FERUZBEK', choice: 'coins' } })
  assert.equal(r1.status, 200, JSON.stringify(r1.body))
  assert.equal(r1.body.balance, SIGNUP_BONUS + 30)
  assert.equal((await u1.c.req('POST', '/api/v1/promocodes/redeem', { json: { code: 'FERUZBEK', choice: 'coins' } })).body.error.code, 'PROMO_ALREADY')
  // the payment still counts for the partner, at the full price
  const o1 = await order(u1.c, { coins: 100, method: 'humo' }, png)
  assert.equal(o1.status, 201, JSON.stringify(o1.body))
  assert.equal(o1.body.order.amount, priceFor(100))
  assert.equal(o1.body.order.discount, 0)

  // user 2 takes the one-time discount
  const u2 = await member('Vali')
  const r2 = await u2.c.req('POST', '/api/v1/promocodes/redeem', { json: { code: 'FERUZBEK', choice: 'discount' } })
  assert.equal(r2.body.mine.discountAvailable, true)
  const o2 = await order(u2.c, { coins: 100, method: 'humo' }, png)
  assert.equal(o2.body.order.amount, discountedPrice(priceFor(100), 20))
  assert.equal(o2.body.order.listAmount, priceFor(100))
  assert.equal((await u2.c.req('GET', '/api/v1/promocodes/mine')).body.mine.discountAvailable, false, 'one-time: taken by the order')
  // a second order meanwhile pays the full price
  const o2b = await order(u2.c, { coins: 50, method: 'humo' }, png)
  assert.equal(o2b.body.order.amount, priceFor(50))
  // rejected → the discount is back
  assert.equal((await a('POST', `/api/v1/admin/payments/${o2.body.order.id}/reject`, { reason: 'Çek notöğri' })).status, 200)
  assert.equal((await u2.c.req('GET', '/api/v1/promocodes/mine')).body.mine.discountAvailable, true)
  const o2c = await order(u2.c, { coins: 100, method: 'humo' }, png)
  assert.equal(o2c.body.order.discount, 20)

  // the admin approves; the partner's numbers add up
  for (const o of [o1, o2b, o2c]) assert.equal((await a('POST', `/api/v1/admin/payments/${o.body.order.id}/approve`)).status, 200)
  const revenue = priceFor(100) + priceFor(50) + discountedPrice(priceFor(100), 20)
  let list = (await a('GET', '/api/v1/admin/promocodes')).body
  let code = list.items.find((x) => x.id === id)
  assert.equal(code.stats.uses, 2)
  assert.equal(code.stats.payers, 2)
  assert.equal(code.stats.orders, 3)
  assert.equal(code.stats.revenue, revenue)
  assert.equal(code.stats.earned, partnerShare(revenue, 25))
  assert.equal(list.totals.revenue, revenue)
  const pays = (await a('GET', '/api/v1/admin/payments?status=approved')).body.items
  assert.ok(pays.every((p) => p.promoCode === 'FERUZBEK'))

  // a payout lowers what is owed
  assert.equal((await a('POST', `/api/v1/admin/promocodes/${id}/payouts`, { amount: 10000, note: 'Click' })).status, 201)
  code = (await a('GET', `/api/v1/admin/promocodes/${id}`)).body
  assert.equal(code.code.stats.paid, 10000)
  assert.equal(code.code.stats.owed, Math.max(0, partnerShare(revenue, 25) - 10000))
  assert.equal(code.people.length, 2)
  assert.equal(code.orders.length, 3)

  // changing the percentage recomputes the share from the whole sum
  const full = code.code
  assert.equal((await a('PUT', `/api/v1/admin/promocodes/${id}`, { ...pick(full), commission: 10 })).status, 200)
  code = (await a('GET', '/api/v1/admin/promocodes')).body.items.find((x) => x.id === id)
  assert.equal(code.stats.earned, partnerShare(revenue, 10))

  // the limit: 3 uses — the third account fits, the fourth doesn't
  const u3 = await member('Sami')
  assert.equal((await u3.c.req('POST', '/api/v1/promocodes/redeem', { json: { code: 'FERUZBEK', choice: 'coins' } })).status, 200)
  const u4 = await member('Gani')
  assert.equal((await u4.c.req('GET', '/api/v1/promocodes/check/FERUZBEK')).body.error.code, 'PROMO_USED_UP')

  // paused codes can't be used; a used code can't be deleted, an unused one can
  const other = await a('POST', '/api/v1/admin/promocodes', { code: 'BAHOR', partner: 'Bahor', coins: 10, discount: 0 })
  assert.equal((await a('PATCH', `/api/v1/admin/promocodes/${other.body.id}`, { active: false })).status, 200)
  assert.equal((await u4.c.req('GET', '/api/v1/promocodes/check/BAHOR')).body.error.code, 'PROMO_PAUSED')
  assert.equal((await u4.c.req('POST', '/api/v1/promocodes/redeem', { json: { code: 'BAHOR', choice: 'discount' } })).status, 409)
  assert.equal((await a('DELETE', `/api/v1/admin/promocodes/${id}`)).body.error.code, 'PROMO_IN_USE')
  assert.equal((await a('DELETE', `/api/v1/admin/promocodes/${other.body.id}`)).status, 200)

  // a choice the code doesn't offer is refused
  const coinsOnly = await a('POST', '/api/v1/admin/promocodes', { code: 'FAQATCOIN', partner: 'Test', coins: 15, discount: 0 })
  assert.equal(coinsOnly.status, 201)
  assert.equal((await u4.c.req('POST', '/api/v1/promocodes/redeem', { json: { code: 'FAQATCOIN', choice: 'discount' } })).body.error.code, 'PROMO_CHOICE')

  // the admin can still delete a used code on purpose (force)
  assert.equal((await a('DELETE', `/api/v1/admin/promocodes/${id}?force=true`)).status, 200)
  assert.equal((await a('GET', `/api/v1/admin/promocodes/${id}`)).status, 404)
})

const pick = (c) => ({
  code: c.code,
  partner: c.partner,
  contact: c.contact,
  note: c.note,
  coins: c.coins,
  discount: c.discount,
  discountRepeat: c.discountRepeat,
  commission: c.commission,
  maxUses: c.maxUses,
  expiresAt: c.expiresAt,
  active: c.active,
})
