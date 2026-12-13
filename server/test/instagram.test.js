// Instagram auto-replies: app settings, Instagram Login (against a fake Instagram), a keyword
// comment → private reply + public answer, follow check, link click, reminder, webhook signature.
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { startServer } from './helpers.js'
import { igMatches } from '../../shared/instagram.js'

const IG_ID = '17841400000000001'
let srv
let fake
const calls = []
let follows = false

before(async () => {
  fake = createServer(async (req, res) => {
    let body = ''
    for await (const c of req) body += c
    const url = new URL(req.url, 'http://x')
    calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: body && req.headers['content-type']?.includes('json') ? JSON.parse(body) : body })
    const send = (o) => (res.writeHead(200, { 'content-type': 'application/json' }), res.end(JSON.stringify(o)))
    if (url.pathname === '/oauth/access_token') return send({ access_token: 'short-token', user_id: IG_ID, permissions: [] })
    if (url.pathname === '/access_token') return send({ access_token: 'long-token', token_type: 'bearer', expires_in: 5184000 })
    if (url.pathname.endsWith('/me')) return send({ user_id: IG_ID, id: 'app-scoped', username: 'omad_test', name: 'Omad', account_type: 'BUSINESS' })
    if (url.pathname.endsWith('/me/subscribed_apps')) return send({ success: true })
    if (url.pathname.endsWith('/me/messages')) return send({ recipient_id: 'x', message_id: `m${calls.length}` })
    if (url.pathname.endsWith('/replies')) return send({ id: 'reply1' })
    if (url.pathname.endsWith('/me/media')) return send({ data: [{ id: 'media1', caption: 'Post', media_type: 'IMAGE', media_url: 'https://x/1.jpg', permalink: 'https://instagram.com/p/1' }] })
    if (url.pathname.endsWith('/igsid-1')) return send({ username: 'fan1', is_user_follow_business: follows })
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'unknown', code: 100 } }))
  })
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${fake.address().port}`
  Object.assign(process.env, { ADMIN_PASSWORD: 'Boshlangich-123', IG_GRAPH_URL: base, IG_OAUTH_URL: base, IG_AUTHORIZE_URL: `${base}/authorize` })
  srv = await startServer()
})
after(async () => {
  await srv.close()
  fake.close()
})

function adminClient() {
  let cookie = null
  return async (method, path, json) => {
    const headers = {}
    if (cookie) headers.cookie = cookie
    if (json !== undefined) headers['content-type'] = 'application/json'
    const res = await fetch(srv.base + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : undefined, redirect: 'manual' })
    for (const s of res.headers.getSetCookie()) if (s.startsWith('qalam_adm=')) cookie = s.split(';')[0]
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() }
  }
}

const SECRET = 'abcdef0123456789abcdef0123456789'
async function hook(payload, secret = SECRET) {
  const raw = JSON.stringify(payload)
  const sig = createHmac('sha256', secret).update(raw).digest('hex')
  return fetch(`${srv.base}/api/v1/ig/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${sig}` }, body: raw })
}
const settle = () => new Promise((r) => setTimeout(r, 150))

test('keywords match', () => {
  assert.ok(igMatches('Menga QalamAI kerak', { match: 'keywords', keywords: ['qalamai'], exact: false }))
  assert.ok(!igMatches('Menga QalamAI kerak', { match: 'keywords', keywords: ['qalamai'], exact: true }))
  assert.ok(igMatches('  qalamai ', { match: 'keywords', keywords: ['QalamAI'], exact: true }))
  assert.ok(igMatches('nima', { match: 'any', keywords: [], exact: false }))
})

test('instagram: connect, comment → DM + reply, follow check, click, reminder', async () => {
  const a = adminClient()
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 200)

  // no app yet
  assert.equal((await a('POST', '/api/v1/admin/instagram/connect')).status, 400)
  const saved = await a('PUT', '/api/v1/admin/instagram/app', { appId: '1234567890', appSecret: SECRET })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.hasSecret, true)
  assert.ok(saved.body.verifyToken.length > 10)
  assert.ok(!JSON.stringify(saved.body).includes(SECRET))

  // Meta's subscription check
  const bad = await fetch(`${srv.base}/api/v1/ig/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42`)
  assert.equal(bad.status, 403)
  const ok = await fetch(`${srv.base}/api/v1/ig/webhook?hub.mode=subscribe&hub.verify_token=${saved.body.verifyToken}&hub.challenge=42`)
  assert.equal(await ok.text(), '42')

  // Instagram Login
  const { url } = (await a('POST', '/api/v1/admin/instagram/connect')).body
  const state = new URL(url).searchParams.get('state')
  assert.ok(new URL(url).searchParams.get('scope').includes('instagram_business_manage_comments'))
  const forged = await a('GET', `/api/v1/ig/oauth/callback?code=abc&state=1.2.3`)
  assert.match(forged.headers.get('location'), /ig=error/)
  const back = await a('GET', `/api/v1/ig/oauth/callback?code=abc%23_&state=${encodeURIComponent(state)}`)
  assert.equal(back.status, 302)
  assert.match(back.headers.get('location'), /ig=ok/)
  const exchange = calls.find((c) => c.path === '/oauth/access_token')
  assert.match(exchange.body, /code=abc(&|$)/)

  let info = (await a('GET', '/api/v1/admin/instagram')).body
  assert.equal(info.accounts.length, 1)
  assert.equal(info.accounts[0].username, 'omad_test')
  assert.equal(info.accounts[0].subscribed, true)
  assert.equal(info.accounts[0].tokenOk, true)
  assert.ok(!JSON.stringify(info).includes('long-token'))

  const media = await a('GET', `/api/v1/admin/instagram/accounts/${IG_ID}/media`)
  assert.equal(media.body.items[0].id, 'media1')

  // a rule
  const rule = {
    accountId: IG_ID,
    name: 'QalamAI',
    triggers: { comment: true, dm: false, share: false },
    match: 'keywords',
    keywords: ['qalamai', 'калам', 'qalamai'],
    exact: false,
    mediaScope: 'all',
    mediaIds: [],
    followCheck: true,
    steps: {
      greeting: { text: 'Assalomu aleykum', button: 'Saytga kiriş' },
      notFollowing: { text: 'Obuna böling', button: '✅ Tugallandi' },
      final: { text: 'Mana havola', button: 'Saytga kiriş', url: 'https://qalamai.uz/', image: null },
    },
    commentReplies: { enabled: true, texts: ['Directga yuborildi 😊', ' '] },
    reminder: { enabled: true, minutes: 10, text: 'Hali ham kutyapman' },
  }
  assert.equal((await a('POST', '/api/v1/admin/instagram/rules', { ...rule, keywords: [] })).status, 400)
  const created = await a('POST', '/api/v1/admin/instagram/rules', rule)
  assert.equal(created.status, 201, JSON.stringify(created.body))
  assert.deepEqual(created.body.keywords, ['qalamai', 'калам'])
  assert.deepEqual(created.body.commentReplies.texts, ['Directga yuborildi 😊'])

  const comment = (id, text, from = 'igsid-1') => ({
    object: 'instagram',
    entry: [{ id: IG_ID, time: Date.now(), changes: [{ field: 'comments', value: { id, text, from: { id: from, username: 'fan1' }, media: { id: 'media1' } } }] }],
  })

  // wrong signature → refused, nothing sent
  assert.equal((await hook(comment('c0', 'qalamai'), 'wrong-secret')).status, 403)
  // a comment without the word → nothing
  calls.length = 0
  await hook(comment('c1', 'zör post'))
  await settle()
  assert.equal(calls.filter((c) => c.path.endsWith('/me/messages')).length, 0)

  // the keyword → private reply with the button + public answer
  assert.equal((await hook(comment('c2', 'Menga Qalamai kerak'))).status, 200)
  await settle()
  const dm = calls.find((c) => c.path.endsWith('/me/messages'))
  assert.deepEqual(dm.body.recipient, { comment_id: 'c2' })
  const btn = dm.body.message.attachment.payload.buttons[0]
  assert.equal(btn.type, 'postback')
  assert.equal(btn.title, 'Saytga kiriş')
  const reply = calls.find((c) => c.path.endsWith('/c2/replies'))
  assert.equal(reply.body.message, 'Directga yuborildi 😊')

  // Meta sends the same comment again → no second DM
  calls.length = 0
  await hook(comment('c2', 'Menga Qalamai kerak'))
  await settle()
  assert.equal(calls.filter((c) => c.path.endsWith('/me/messages')).length, 0)

  // tap while not following → «obuna böling»
  const tap = { object: 'instagram', entry: [{ id: IG_ID, time: Date.now(), messaging: [{ sender: { id: 'igsid-1' }, recipient: { id: IG_ID }, timestamp: Date.now(), postback: { mid: 'p1', title: 'Saytga kiriş', payload: btn.payload } }] }] }
  calls.length = 0
  await hook(tap)
  await settle()
  let sent = calls.filter((c) => c.path.endsWith('/me/messages'))
  assert.equal(sent.length, 1)
  assert.equal(sent[0].body.message.attachment.payload.text, 'Obuna böling')
  assert.deepEqual(sent[0].body.recipient, { id: 'igsid-1' })

  // follows now → the link (through our click counter)
  follows = true
  calls.length = 0
  await hook(tap)
  await settle()
  sent = calls.filter((c) => c.path.endsWith('/me/messages'))
  assert.equal(sent.length, 1)
  const link = sent[0].body.message.attachment.payload.buttons[0]
  assert.equal(link.type, 'web_url')
  assert.match(link.url, /\/api\/v1\/ig\/go\/igx_/)

  // reminder after 10 minutes when the link was not opened
  const now = Date.now()
  calls.length = 0
  await srv.app.ctx.instagram.tick(now + 5 * 60_000)
  assert.equal(calls.filter((c) => c.path.endsWith('/me/messages')).length, 0)
  await srv.app.ctx.instagram.tick(now + 11 * 60_000)
  sent = calls.filter((c) => c.path.endsWith('/me/messages'))
  assert.equal(sent.length, 1)
  assert.equal(sent[0].body.message.attachment.payload.text, 'Hali ham kutyapman')
  calls.length = 0
  await srv.app.ctx.instagram.tick(now + 12 * 60_000)
  assert.equal(calls.filter((c) => c.path.endsWith('/me/messages')).length, 0)

  // the click is counted and redirected
  const runId = link.url.split('/go/')[1]
  const go = await fetch(`${srv.base}/api/v1/ig/go/${runId}`, { redirect: 'manual' })
  assert.equal(go.status, 302)
  assert.equal(go.headers.get('location'), 'https://qalamai.uz/')

  info = (await a('GET', '/api/v1/admin/instagram')).body
  assert.deepEqual(info.rules[0].stats, { total: 1, opened: 1, sent: 1, clicked: 1, failed: 0 })
  assert.equal(info.runs[0].username, 'fan1')
  assert.ok(info.events.length > 0)

  // switch off → comments are ignored
  assert.equal((await a('PATCH', `/api/v1/admin/instagram/rules/${created.body.id}`, { active: false })).body.active, false)
  calls.length = 0
  await hook(comment('c3', 'qalamai', 'igsid-2'))
  await settle()
  assert.equal(calls.filter((c) => c.path.endsWith('/me/messages')).length, 0)

  assert.equal((await a('DELETE', `/api/v1/admin/instagram/rules/${created.body.id}`)).status, 200)
  assert.equal((await a('DELETE', `/api/v1/admin/instagram/accounts/${IG_ID}`)).status, 200)
})
