import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, startServer } from './helpers.js'

let srv
before(async () => {
  process.env.ADMIN_PASSWORD = 'Boshlangich-123'
  srv = await startServer()
})
after(() => srv.close())

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

/** fetch that keeps the admin cookie */
function adminClient() {
  let cookie = null
  return async (method, path, json) => {
    const headers = { 'user-agent': UA }
    if (cookie) headers.cookie = cookie
    if (json !== undefined) headers['content-type'] = 'application/json'
    const res = await fetch(srv.base + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : undefined })
    for (const s of res.headers.getSetCookie()) if (s.startsWith('qalam_adm=')) cookie = s.split(';')[0]
    return { status: res.status, body: await res.json().catch(() => null), cookie }
  }
}

test('admin: password sign-in, guarded routes, password change ends old sessions', async () => {
  const a = adminClient()
  assert.equal((await a('GET', '/api/v1/admin/stats')).status, 401)
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'notogri-parol' })).status, 401)
  const ok = await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })
  assert.equal(ok.status, 200)
  assert.equal((await a('GET', '/api/v1/admin/me')).status, 200)

  // a second admin session, then the password changes from the first one
  const b = adminClient()
  await b('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })
  assert.equal((await b('GET', '/api/v1/admin/me')).status, 200)
  assert.equal((await a('POST', '/api/v1/admin/password', { current: 'xato', next: 'Yangi-parol-77' })).status, 400)
  assert.equal((await a('POST', '/api/v1/admin/password', { current: 'Boshlangich-123', next: 'Yangi-parol-77' })).status, 200)
  assert.equal((await a('GET', '/api/v1/admin/me')).status, 200, 'the changing session continues')
  assert.equal((await b('GET', '/api/v1/admin/me')).status, 401, 'other sessions end')
  assert.equal((await adminClient()('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 401, 'env password no longer works')
})

test('page views + sign-up attribution show up in stats and the user list', async () => {
  const vid = 'v_test_visitor_0001'
  const beacon = (body) =>
    fetch(`${srv.base}/api/v1/t`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify(body) })
  let r = await beacon({ v: vid, s: 's_test_session_01', p: '/', e: true, r: 'https://www.google.com/search?q=qalam+ai', tz: 'Asia/Tashkent', l: 'uz-UZ', sc: '390x844' })
  assert.equal(r.status, 200)
  await beacon({ v: vid, s: 's_test_session_01', p: '/auth', tz: 'Asia/Tashkent', l: 'uz-UZ' })
  // bots are ignored
  await fetch(`${srv.base}/api/v1/t`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Googlebot/2.1' }, body: JSON.stringify({ v: 'v_bot_000000001', s: 's_bot_000000001', p: '/', e: true }) })

  const c = client(srv.base) // no guest first: the helper's own cookie header would replace qalam_vid
  const reg = await c.req('POST', '/api/v1/auth/register', {
    json: { login: 'stat@example.com', password: 'parol12345', name: 'Statistik' },
    headers: { cookie: `qalam_vid=${vid}`, 'user-agent': UA },
  })
  assert.equal(reg.status, 200, JSON.stringify(reg.body))

  const a = adminClient()
  await a('POST', '/api/v1/admin/login', { password: 'Yangi-parol-77' })
  const s = (await a('GET', '/api/v1/admin/stats?days=7')).body
  assert.equal(s.kpi.visitors, 1)
  assert.equal(s.kpi.views, 2)
  assert.equal(s.kpi.signups, 1)
  assert.equal(s.series.length, 7)
  assert.deepEqual(s.countries[0], { key: 'UZ', n: 1 })
  assert.equal(s.sources[0].key, 'search')
  assert.equal(s.searchEngines[0].key, 'Google')
  assert.equal(s.searchTerms[0].key, 'qalam ai')
  assert.equal(s.devices[0].key, 'mobile')

  const list = (await a('GET', '/api/v1/admin/users?q=stat@')).body
  assert.equal(list.total, 1)
  const u = list.items[0]
  assert.equal(u.method, 'password')
  assert.equal(u.country, 'UZ')
  assert.equal(u.source, 'search')
  assert.equal(u.referrer, 'google.com')
  assert.equal(u.device, 'mobile')
  assert.ok(u.registeredAt)

  const d = (await a('GET', `/api/v1/admin/users/${u.id}`)).body
  assert.equal(d.journey.length, 2)
  assert.equal(d.user.signup.landing, '/')
  const g = await a('POST', `/api/v1/admin/users/${u.id}/coins`, { amount: 25, note: 'sovğa' })
  assert.equal(g.status, 200)

  const us = (await a('GET', '/api/v1/admin/users/stats?days=30')).body
  assert.equal(us.totals.period, 1)
  assert.equal(us.methods[0].key, 'password')
})

test('Search Console verification file is served once set', async () => {
  const a = adminClient()
  await a('POST', '/api/v1/admin/login', { password: 'Yangi-parol-77' })
  assert.equal((await fetch(`${srv.base}/google0123abcd4567ef89.html`)).status, 404)
  assert.equal((await a('PATCH', '/api/v1/admin/settings', { gscFile: 'yomon.html' })).status, 400)
  const set = await a('PATCH', '/api/v1/admin/settings', { gscFile: 'google-site-verification: google0123abcd4567ef89.html', ga4Id: 'g-abc123xyz' })
  assert.equal(set.status, 200, JSON.stringify(set.body))
  const res = await fetch(`${srv.base}/google0123abcd4567ef89.html`)
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'google-site-verification: google0123abcd4567ef89.html')
  const t = await (await fetch(`${srv.base}/api/v1/t`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: '{}' })).json()
  assert.equal(t.ga, 'G-ABC123XYZ')
})

test('admin: block / unblock, sign out everywhere and a personal message', async () => {
  const c = client(srv.base)
  const reg = await c.req('POST', '/api/v1/auth/register', { json: { login: 'blok@example.com', password: 'parol12345', name: 'Bloklanuvçi' } })
  assert.equal(reg.status, 200, JSON.stringify(reg.body))
  const id = reg.body.user.id
  assert.equal((await c.req('GET', '/api/v1/me')).status, 200)

  const a = adminClient()
  await a('POST', '/api/v1/admin/login', { password: 'Yangi-parol-77' })

  // a message to this one person lands in their notifications with the admin's own words
  assert.equal((await a('POST', `/api/v1/admin/users/${id}/message`, { title: 'Salom', body: 'x' })).status, 400)
  const m = await a('POST', `/api/v1/admin/users/${id}/message`, { title: 'Salom', body: 'Sizga sovğa tayyor' })
  assert.equal(m.status, 200, JSON.stringify(m.body))
  const list = (await c.req('GET', '/api/v1/notifications')).body
  const mine = list.items.find((n) => n.id === m.body.id)
  assert.equal(mine.kind, 'announce')
  assert.equal(mine.title, 'Salom')
  assert.equal(mine.body, 'Sizga sovğa tayyor')
  assert.equal(mine.data.personal, true)
  assert.equal((await a('GET', `/api/v1/admin/users/${id}`)).body.messages[0].title, 'Salom')

  // the full page: extra sections, rename, one session ended
  const full = (await a('GET', `/api/v1/admin/users/${id}?full=1`)).body
  assert.deepEqual(full.payments, [])
  assert.equal(full.paid.count, 0)
  assert.equal(full.coinTotals.signup.plus > 0, true)
  assert.ok(Array.isArray(full.support) && Array.isArray(full.originality) && Array.isArray(full.referrals.invited))
  assert.equal((await a('GET', `/api/v1/admin/users/${id}`)).body.payments, undefined, 'the drawer stays light')
  assert.equal((await a('PATCH', `/api/v1/admin/users/${id}`, { name: '  Yangi   Ism ' })).body.name, 'Yangi Ism')
  const sid = full.sessions[0].id
  assert.equal((await a('DELETE', `/api/v1/admin/users/${id}/sessions/${sid}`)).status, 200)
  assert.equal((await a('DELETE', `/api/v1/admin/users/${id}/sessions/${sid}`)).status, 404)
  const c3 = client(srv.base)
  await c3.req('POST', '/api/v1/auth/login', { json: { login: 'blok@example.com', password: 'parol12345' } })
  assert.equal((await c3.req('GET', '/api/v1/me')).status, 200)

  // blocked: the open session and sign-in are refused, the list shows them under «Bloklanganlar»
  const b = await a('POST', `/api/v1/admin/users/${id}/block`, { reason: 'spam' })
  assert.equal(b.status, 200)
  const me = await c.req('GET', '/api/v1/me')
  assert.equal(me.status, 403)
  assert.equal(me.body.error.code, 'ACCOUNT_BLOCKED')
  assert.equal((await c.req('POST', '/api/v1/auth/refresh')).status, 401, 'sessions were closed')
  const login = await client(srv.base).req('POST', '/api/v1/auth/login', { json: { login: 'blok@example.com', password: 'parol12345' } })
  assert.equal(login.status, 403)
  assert.match(login.body.error.message, /spam/)
  const blocked = (await a('GET', '/api/v1/admin/users?status=blocked')).body
  assert.deepEqual(blocked.items.map((u) => u.id), [id])
  assert.equal(blocked.items[0].blocked, true)
  assert.equal((await a('GET', `/api/v1/admin/users/${id}`)).body.user.blockedReason, 'spam')

  // unblocked: signs in again; then "sign out everywhere" ends that session
  assert.equal((await a('DELETE', `/api/v1/admin/users/${id}/block`)).status, 200)
  const c2 = client(srv.base)
  assert.equal((await c2.req('POST', '/api/v1/auth/login', { json: { login: 'blok@example.com', password: 'parol12345' } })).status, 200)
  const out = await a('POST', `/api/v1/admin/users/${id}/logout`)
  assert.equal(out.status, 200)
  assert.ok(out.body.ended >= 1)
  assert.equal((await c2.req('POST', '/api/v1/auth/refresh')).status, 401)
})
