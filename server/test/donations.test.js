// Donations («Qöllab-quvvatlaş»): public info, a receipt, the team approves (wall + thank-you) or rejects.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, samplePng, startServer } from './helpers.js'
import { DONATE_GOAL, DONATE_MIN } from '../../shared/donate.js'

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
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, type, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) }
  }
}

const donate = async (c, fields, receipt) => {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v))
  if (receipt) form.append('receipt', new Blob([receipt.data], { type: receipt.type }), receipt.name)
  return c.req('POST', '/api/v1/donations', { form })
}

test('donations: info, receipt, approve → wall + thanks, reject, settings', async () => {
  const a = adminClient()
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 200)
  const png = { data: await samplePng(), type: 'image/png', name: 'chek.png' }

  // public, no session needed
  const info0 = await fetch(`${srv.base}/api/v1/donations`).then((r) => r.json())
  assert.equal(info0.enabled, true)
  assert.equal(info0.goal.amount, DONATE_GOAL)
  assert.equal(info0.goal.raised, 0)
  assert.deepEqual(info0.wall, [])

  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `d${Math.random().toString(36).slice(2, 10)}@test.uz`
  const reg = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Homiy' } })
  assert.equal(reg.status, 200)

  // no card yet
  assert.equal((await donate(c, { amount: 15000, method: 'humo' }, png)).body.error.code, 'PAY_METHOD_OFF')
  assert.equal((await a('PUT', '/api/v1/admin/payment-cards', { humo: { number: '9860 1234 5678 9012', holder: 'Qalam AI', enabled: true } })).status, 200)

  assert.equal((await donate(c, { amount: DONATE_MIN - 1, method: 'humo' }, png)).body.error.code, 'DONATE_RANGE')
  assert.equal((await donate(c, { amount: 15000, method: 'humo' })).body.error.code, 'RECEIPT_REQUIRED')

  const ok = await donate(c, { amount: '15 000', method: 'humo', name: '  Aziza  ', message: 'Omad! 💚', public: '1' }, png)
  assert.equal(ok.status, 201, JSON.stringify(ok.body))
  assert.equal(ok.body.donation.amount, 15000)
  assert.equal(ok.body.donation.name, 'Aziza')
  // the same receipt twice is refused
  assert.equal((await donate(c, { amount: 15000, method: 'humo' }, png)).body.error.code, 'RECEIPT_USED')

  const list = await a('GET', '/api/v1/admin/donations')
  assert.equal(list.body.counts.pending, 1)
  const id = list.body.items[0].id
  const receipt = await a('GET', `/api/v1/admin/donations/${id}/receipt`)
  assert.equal(receipt.status, 200)
  assert.match(receipt.type, /image\/png/)

  // approve with what actually arrived
  const ap = await a('POST', `/api/v1/admin/donations/${id}/approve`, { amount: 20000 })
  assert.equal(ap.status, 200, JSON.stringify(ap.body))
  assert.equal(ap.body.amount, 20000)
  assert.equal((await a('POST', `/api/v1/admin/donations/${id}/approve`)).status, 409)

  // today / this week / this month count the approved söm
  const per = (await a('GET', '/api/v1/admin/donations')).body.periods
  for (const k of ['day', 'week', 'month']) assert.deepEqual(per[k], { n: 1, som: 20000 }, k)
  assert.equal(per.prevDay.som, 0)
  assert.equal(per.days.length, 14)
  assert.equal(per.days[13], 20000)

  const info1 = await fetch(`${srv.base}/api/v1/donations`).then((r) => r.json())
  assert.equal(info1.goal.raised, 20000)
  assert.equal(info1.goal.supporters, 1)
  assert.equal(info1.wall.length, 1)
  assert.equal(info1.wall[0].name, 'Aziza')
  assert.equal(info1.wall[0].message, 'Omad! 💚')

  const notes = await c.req('GET', '/api/v1/notifications')
  assert.ok(notes.body.items.some((n) => n.kind === 'donation.thanks' && n.data.amount === 20000), JSON.stringify(notes.body))

  // a thank-you note from the team reaches the donor as a notice, and the admin list keeps it
  const note = 'Hurmatli Ali! 20 000 söm yordamingiz uçun rahmat 💚'
  const rp = await a('POST', `/api/v1/admin/donations/${id}/reply`, { text: `  ${note}  ` })
  assert.equal(rp.status, 200, JSON.stringify(rp.body))
  assert.equal(rp.body.reply, note)
  const notes2 = await c.req('GET', '/api/v1/notifications')
  assert.ok(notes2.body.items.some((n) => n.kind === 'donation.reply' && n.data.reply === note), JSON.stringify(notes2.body))
  const listed = await a('GET', '/api/v1/admin/donations?status=approved')
  assert.equal(listed.body.items.find((x) => x.id === id).reply, note)
  assert.equal((await a('POST', `/api/v1/admin/donations/${id}/reply`, { text: '' })).status, 400)

  // hidden from the wall, still counted
  assert.equal((await a('POST', `/api/v1/admin/donations/${id}/hide`, { public: false })).status, 200)
  const info2 = await fetch(`${srv.base}/api/v1/donations`).then((r) => r.json())
  assert.equal(info2.wall.length, 0)
  assert.equal(info2.goal.raised, 20000)

  // a second gift is rejected (approve without a body keeps the donor's sum — tested on another below)
  const png2 = { data: Buffer.concat([await samplePng(), Buffer.from([0])]), type: 'image/png', name: 'chek2.png' }
  const second = await donate(c, { amount: 5000, method: 'humo', public: '0' }, png2)
  assert.equal(second.status, 201)
  const rj = await a('POST', `/api/v1/admin/donations/${second.body.donation.id}/reject`, { reason: 'Pul tuşmadi' })
  assert.equal(rj.body.status, 'rejected')
  assert.equal((await a('POST', `/api/v1/admin/donations/${second.body.donation.id}/reply`, { text: 'Rahmat!' })).status, 409)

  const png3 = { data: Buffer.concat([await samplePng(), Buffer.from([1])]), type: 'image/png', name: 'chek3.png' }
  const third = await donate(c, { amount: 7000, method: 'humo' }, png3)
  const ap3 = await a('POST', `/api/v1/admin/donations/${third.body.donation.id}/approve`)
  assert.equal(ap3.body.amount, 7000)

  // settings: goal and switching off
  const set = await a('PUT', '/api/v1/admin/donation-settings', { goal: 5_000_000, enabled: false })
  assert.deepEqual(set.body, { enabled: false, goal: 5_000_000 })
  const info3 = await fetch(`${srv.base}/api/v1/donations`).then((r) => r.json())
  assert.equal(info3.enabled, false)
  assert.equal(info3.goal.amount, 5_000_000)
  const png4 = { data: Buffer.concat([await samplePng(), Buffer.from([2])]), type: 'image/png', name: 'chek4.png' }
  assert.equal((await donate(c, { amount: 5000, method: 'humo' }, png4)).body.error.code, 'DONATE_OFF')
})

test('Tashkent day and week starts', async () => {
  const { tashkentDayStart, tashkentWeekStart } = await import('../src/modules/donations/routes.js')
  // Wed 2026-12-16 02:00 Tashkent = Tue 21:00 UTC
  const now = new Date('2026-12-15T21:00:00Z')
  assert.equal(tashkentDayStart(now).toISOString(), '2026-12-15T19:00:00.000Z')
  assert.equal(tashkentWeekStart(now).toISOString(), '2026-12-13T19:00:00.000Z') // Mon 14th 00:00 Tashkent
  // a Monday morning is its own week start
  assert.equal(tashkentWeekStart(new Date('2026-12-14T03:00:00Z')).toISOString(), '2026-12-13T19:00:00.000Z')
})
