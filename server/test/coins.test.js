import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { client, startServer } from './helpers.js'
import { COIN_COSTS, COIN_PACKS, SIGNUP_BONUS, docCost, docPages } from '../../shared/coins.js'
import { schema } from '../src/db/index.js'
import { ID_PREFIX, newId } from '../src/lib/ids.js'

let srv
before(async () => {
  srv = await startServer()
})
after(() => srv?.close())

async function member() {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `u${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Test' } })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { c, user: r.body.user }
}

// the welcome gift is small (it buys nothing big): spending tests top the account up first
const TOP_UP = 100
const toppedUp = async () => {
  const m = await member()
  await srv.app.ctx.coins.credit(m.user.id, TOP_UP, { item: 'test', ref: `top-${m.user.id}` })
  return m
}

describe('QalamCoin', () => {
  test('prices are public', async () => {
    const r = await client(srv.base).req('GET', '/api/v1/coins/prices')
    assert.equal(r.status, 200)
    assert.equal(r.body.costs.referat.cost, COIN_COSTS.referat.cost)
    assert.equal(r.body.packs.length, COIN_PACKS.length)
  })

  test('registration gives the welcome bonus once, and the account is not premium', async () => {
    const { c, user } = await member()
    assert.equal(SIGNUP_BONUS, 40, 'the welcome bonus is 40 coins')
    assert.equal(user.coins, SIGNUP_BONUS)
    assert.equal(user.premium, false)
    assert.equal(user.tier, null)
    const w = await c.req('GET', '/api/v1/coins')
    assert.equal(w.body.balance, SIGNUP_BONUS)
    assert.deepEqual(w.body.history.map((h) => h.reason), ['signup'])
  })

  test('guests cannot spend', async () => {
    const g = client(srv.base)
    await g.req('POST', '/api/v1/auth/guest')
    const r = await g.req('POST', '/api/v1/coins/spend', { json: { action: 'prezentatsiya', ref: 'guest-try-1' } })
    assert.equal(r.status, 403)
    assert.equal(r.body.error.code, 'REGISTER_REQUIRED')
  })

  test('spending charges once per ref and refuses when the balance is short', async () => {
    const { c } = await toppedUp()
    const a = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'prezentatsiya', ref: 'req-0001' } })
    assert.equal(a.status, 200)
    assert.equal(a.body.balance, SIGNUP_BONUS + TOP_UP - COIN_COSTS.prezentatsiya.cost)
    const again = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'prezentatsiya', ref: 'req-0001' } })
    assert.equal(again.body.balance, a.body.balance)
    assert.equal(again.body.repeated, true)

    const big = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'kurs-ishi', ref: 'req-0002' } })
    assert.equal(big.status, 402)
    assert.equal(big.body.error.code, 'NOT_ENOUGH_COINS')
    assert.equal(big.body.error.details.balance, a.body.balance)
  })

  test('documents are priced by their pages: the standard size keeps its price', () => {
    assert.equal(docCost('kurs-ishi', 30), 190)
    assert.equal(docCost('kurs-ishi', 50), 317)
    assert.equal(docCost('referat', 5), 40)
    assert.equal(docCost('oquv-qollanma', 20), 120)
    assert.equal(docCost('diplom', 70), 400)
    // outside the range: kept inside it; nothing given: the standard size
    assert.equal(docPages('referat', 1), 3)
    assert.equal(docPages('mustaqil-ish', 500), 30)
    assert.equal(docCost('referat'), COIN_COSTS.referat.cost)
    // types without pages keep one price
    assert.equal(docCost('biznes-reja', 40), COIN_COSTS['biznes-reja'].cost)
    assert.equal(docCost('prezentatsiya', 20), COIN_COSTS.prezentatsiya.cost)
  })

  test('spending for a document charges for its pages', async () => {
    const { c } = await toppedUp()
    const r = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'referat', pages: 5, ref: 'pages-0001' } })
    assert.equal(r.status, 200)
    assert.equal(r.body.cost, 40)
    // a too-small number does not make it cheaper than the type's smallest size
    const tiny = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'maqola', pages: 1, ref: 'pages-0002' } })
    assert.equal(tiny.body.cost, docCost('maqola', 3))
  })

  test('parallel spends never overdraw', async () => {
    const { c } = await member()
    // the welcome bonus pays for only so many presentations: the rest are refused, never overdrawn
    const fits = Math.floor(SIGNUP_BONUS / COIN_COSTS.prezentatsiya.cost)
    const rs = await Promise.all([1, 2, 3, 4, 5].map((i) => c.req('POST', '/api/v1/coins/spend', { json: { action: 'prezentatsiya', ref: `par-${i}-xx` } })))
    assert.equal(rs.filter((r) => r.status === 200).length, fits)
    assert.equal((await c.req('GET', '/api/v1/coins')).body.balance, SIGNUP_BONUS - fits * COIN_COSTS.prezentatsiya.cost)
  })

  test('refund gives coins back once', async () => {
    const { c } = await toppedUp()
    const spent = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'prezentatsiya', ref: 'ref-fail-1' } })
    assert.equal(spent.status, 200)
    const r1 = await c.req('POST', '/api/v1/coins/refund', { json: { ref: 'ref-fail-1' } })
    const r2 = await c.req('POST', '/api/v1/coins/refund', { json: { ref: 'ref-fail-1' } })
    assert.equal(r1.body.balance, SIGNUP_BONUS + TOP_UP)
    assert.equal(r2.body.balance, SIGNUP_BONUS + TOP_UP)
  })

  test('a demo purchase credits the pack and unlocks premium limits', async () => {
    const { c } = await member()
    const p = await c.req('POST', '/api/v1/coins/purchase', { json: { pack: 'c300' } })
    assert.equal(p.status, 200)
    assert.equal(p.body.balance, SIGNUP_BONUS + 300)
    const me = await c.req('GET', '/api/v1/me')
    assert.equal(me.body.premium, true)
    assert.equal(me.body.limits.plan, 'premium')
    assert.equal(me.body.coins, SIGNUP_BONUS + 300)
    assert.equal(p.body.tier, 'Pro')
    assert.equal(me.body.tier, 'Pro')
    // a smaller pack later does not lower the tier; a bigger one raises it
    await c.req('POST', '/api/v1/coins/purchase', { json: { pack: 'c100' } })
    assert.equal((await c.req('GET', '/api/v1/me')).body.tier, 'Pro')
    await c.req('POST', '/api/v1/coins/purchase', { json: { pack: 'c1000' } })
    assert.equal((await c.req('GET', '/api/v1/me')).body.tier, 'Max')
  })

  test('only admins can grant', async () => {
    const { c, user } = await member()
    const r = await c.req('POST', '/api/v1/coins/grant', { json: { userId: user.id, amount: 100 } })
    assert.equal(r.status, 403)
  })
})

describe('welcome bonus: once per device', () => {
  const vid = () => `v_${Math.random().toString(36).slice(2, 14)}`
  const signUp = async (cookie) => {
    const c = client(srv.base)
    const login = `d${Math.random().toString(36).slice(2, 10)}@test.uz`
    const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Device' }, headers: { cookie } })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    return { c, login, user: r.body.user }
  }
  const bareUser = async () => {
    const [u] = await srv.app.ctx.db.insert(schema.users).values({ id: newId(ID_PREFIX.user), name: 'X', isGuest: false }).returning()
    return u.id
  }

  test('a second account from the same browser gets no coins, and is told why', async () => {
    const v = vid()
    const a = await signUp(`qalam_vid=${v}`)
    assert.equal(a.user.coins, SIGNUP_BONUS)
    const b = await signUp(`qalam_vid=${v}`)
    assert.equal(b.user.coins, 0)
    assert.equal(b.user.bonusWithheld, 'device')
    const w = await b.c.req('GET', '/api/v1/coins')
    assert.equal(w.body.balance, 0)
    assert.deepEqual(w.body.history.map((h) => [h.reason, h.delta]), [['signup', 0]])
    const n = await b.c.req('GET', '/api/v1/notifications')
    assert.ok(n.body.items.some((x) => x.kind === 'welcome.withheld'))
    // another browser still gets it
    const other = await signUp(`qalam_vid=${vid()}`)
    assert.equal(other.user.coins, SIGNUP_BONUS)
    // bought coins are never limited
    await srv.app.ctx.coins.credit(b.user.id, 23, { item: 'test', ref: `buy-${b.user.id}` })
    assert.equal((await b.c.req('GET', '/api/v1/coins')).body.balance, 23)
  })

  test('signing in to an account marks the browser too', async () => {
    const a = await signUp(`qalam_vid=${vid()}`)
    const v = vid()
    const c = client(srv.base)
    const r = await c.req('POST', '/api/v1/auth/login', { json: { login: a.login, password: 'parol12345' }, headers: { cookie: `qalam_vid=${v}` } })
    assert.equal(r.status, 200)
    const b = await signUp(`qalam_vid=${v}`)
    assert.equal(b.user.coins, 0)
  })

  test('same fingerprint on the same IP counts as one device; the IP alone has a daily cap', async () => {
    const coins = srv.app.ctx.coins
    const fp = 'ab'.repeat(32)
    const first = await coins.signupBonus(await bareUser(), { vid: vid(), fp, ip: '203.0.113.7' })
    assert.equal(first.withheld, null)
    const again = await coins.signupBonus(await bareUser(), { vid: vid(), fp, ip: '203.0.113.7' })
    assert.equal(again.withheld, 'device')
    assert.equal(again.balance, 0)
    // the same phone model elsewhere is another device
    const elsewhere = await coins.signupBonus(await bareUser(), { vid: vid(), fp, ip: '198.51.100.9' })
    assert.equal(elsewhere.withheld, null)

    const ip = '192.0.2.44'
    for (let i = 0; i < 3; i++) assert.equal((await coins.signupBonus(await bareUser(), { vid: vid(), fp: 'cd'.repeat(32 - i), ip })).withheld, null)
    const fourth = await coins.signupBonus(await bareUser(), { vid: vid(), fp: 'ef'.repeat(32), ip })
    assert.equal(fourth.withheld, 'ip')
    // asking twice for one account changes nothing
    const id = await bareUser()
    const once = await coins.signupBonus(id, { vid: vid(), ip: '203.0.113.200' })
    const twice = await coins.signupBonus(id, { vid: vid(), ip: '203.0.113.200' })
    assert.equal(twice.repeated, true)
    assert.equal(twice.balance, once.balance)
  })
})
