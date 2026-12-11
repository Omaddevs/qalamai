import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { client, samplePng, startServer } from './helpers.js'
import { costOf } from '../../shared/coins.js'
import { INVITE_RESERVED, INVITE_TEMPLATES, checkInviteSlug, normalizeInvite, renderInvitePage } from '../../shared/invite.js'

let srv
before(async () => {
  srv = await startServer()
})
after(() => srv.close())

const data = () => {
  const d = structuredClone(INVITE_TEMPLATES[0].data)
  d.names.a = 'Jasur <b>'
  return d
}

test('every public page address is reserved, so no invitation can hide it', () => {
  const src = readFileSync(new URL('../../src/landing/pages.js', import.meta.url), 'utf8')
  // fixed pages (path: '/narxlar') and product pages (slug: 'referat-yaratish', served at /<slug>)
  const paths = [...src.matchAll(/path: '\/([a-z0-9-]+)/g)].map((m) => m[1])
  const products = src.slice(src.indexOf('PRODUCT_PAGES')).split('].map')[0]
  const slugs = [...products.matchAll(/slug: '([a-z0-9-]+)'/g)].map((m) => m[1])
  assert.ok(paths.length > 8 && slugs.length >= 3)
  for (const seg of [...paths, ...slugs]) assert.ok(INVITE_RESERVED.has(seg), `${seg} must be in INVITE_RESERVED`)
  for (const seg of ['admin', 'api', 'b', 'v', 'narxlar', 'vositalar']) assert.equal(checkInviteSlug(seg).ok, false, seg)
  assert.equal(checkInviteSlug('jasur-madina').ok, true)
  assert.equal(checkInviteSlug('a--b').ok, false)
  assert.equal(checkInviteSlug('-ab').ok, false)
})

test('renderer escapes text and drops foreign addresses', () => {
  const d = data()
  d.sections[0].photo = 'https://evil.example/x.png'
  d.sections[2].map = 'javascript:alert(1)'
  d.theme.bg = 'red;}body{display:none'
  const clean = normalizeInvite(d)
  assert.equal(clean.sections[0].photo, null)
  assert.equal(clean.sections[2].map, '')
  assert.equal(clean.theme.bg, INVITE_TEMPLATES.find((x) => x.id === 'inv-lenta').data.theme.bg)
  const html = renderInvitePage(d, {})
  assert.match(html, /Jasur &lt;b&gt;/)
  assert.doesNotMatch(html, /evil\.example|javascript:/)
  assert.doesNotMatch(renderInvitePage(d, { static: true }), /<script/)
})

async function member(coins = 0) {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `u${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Test' } })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  if (coins) await srv.app.ctx.coins.credit(r.body.user.id, coins, { item: 'test', ref: `top-${r.body.user.id}` })
  const me = (await c.req('GET', '/api/v1/me')).body
  return { c, coins: me.user?.coins ?? me.coins }
}

test('a new address costs 155 coins (20 000 söm) once per invitation; guests cannot publish', async () => {
  const cost = costOf('taklifnoma-sayt')
  assert.equal(cost, 155)
  const g = client(srv.base)
  await g.req('POST', '/api/v1/auth/guest')
  const asGuest = await g.req('PUT', '/api/v1/invites/mehmon-toy', { json: { designId: 'g-1', data: data() } })
  assert.equal(asGuest.status, 403)
  assert.equal(asGuest.body.error?.code ?? asGuest.body.code, 'REGISTER_REQUIRED')

  const poor = await member(0)
  const no = await poor.c.req('PUT', '/api/v1/invites/kambag-toy', { json: { designId: 'p-1', data: data() } })
  assert.equal(no.status, 402)
  assert.equal((await fetch(`${srv.base}/kambag-toy`)).status, 404)

  const rich = await member(200)
  const pub = await rich.c.req('PUT', '/api/v1/invites/boy-toy', { json: { designId: 'r-1', data: data() } })
  assert.equal(pub.status, 200, JSON.stringify(pub.body))
  assert.equal(pub.body.balance, rich.coins - cost)
  // updating, moving to another name, unpublishing and publishing again: all free
  const upd = await rich.c.req('PUT', '/api/v1/invites/boy-toy-2', { json: { designId: 'r-1', data: data() } })
  assert.equal(upd.status, 200)
  assert.equal(upd.body.balance, undefined)
  assert.equal((await rich.c.req('DELETE', '/api/v1/invites/boy-toy-2')).status, 200)
  assert.deepEqual((await rich.c.req('GET', '/api/v1/invites/design/r-1')).body, { page: null, paid: true })
  assert.equal((await rich.c.req('GET', '/api/v1/invites/design/r-2')).body.paid, false)
  assert.equal((await rich.c.req('PUT', '/api/v1/invites/boy-toy', { json: { designId: 'r-1', data: data() } })).status, 200)
  const me = (await rich.c.req('GET', '/api/v1/me')).body
  assert.equal(me.user?.coins ?? me.coins, rich.coins - cost)
  // a second invitation pays again
  assert.equal((await rich.c.req('PUT', '/api/v1/invites/boy-toy-3', { json: { designId: 'r-2', data: data() } })).status, 402)
})

test('publish → page at /<slug> → guests answer → owner sees answers', async () => {
  const { c } = await member(200)

  assert.equal((await c.req('GET', '/api/v1/invites/check/narxlar')).body.available, false)
  assert.equal((await c.req('GET', '/api/v1/invites/check/jasur-madina')).body.available, true)

  // a picture: stored as WebP and served back
  const form = new FormData()
  form.append('file', new Blob([await samplePng()], { type: 'image/png' }), 'a.png')
  const up = await c.req('POST', '/api/v1/invites/media', { form })
  assert.equal(up.status, 200, JSON.stringify(up.body))
  assert.match(up.body.url, /^\/api\/v1\/i\/media\/img_[A-Za-z0-9]{16}\.webp$/)
  const img = await fetch(srv.base + up.body.url)
  assert.equal(img.headers.get('content-type'), 'image/webp')

  // a song: kept as is, byte ranges answered
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, 7)])
  const af = new FormData()
  af.append('file', new Blob([mp3], { type: 'audio/mpeg' }), 'song.mp3')
  const au = await c.req('POST', '/api/v1/invites/media', { form: af })
  assert.equal(au.status, 200, JSON.stringify(au.body))
  const part = await fetch(srv.base + au.body.url, { headers: { range: 'bytes=0-99' } })
  assert.equal(part.status, 206)
  assert.equal((await part.arrayBuffer()).byteLength, 100)
  const bad = new FormData()
  bad.append('file', new Blob([Buffer.from('not music at all')], { type: 'audio/mpeg' }), 'x.mp3')
  assert.equal((await c.req('POST', '/api/v1/invites/media', { form: bad })).status, 400)

  const d = data()
  d.sections[0].photo = up.body.url
  d.music = { src: au.body.url, name: 'Song' }
  const pub = await c.req('PUT', '/api/v1/invites/jasur-madina', { json: { designId: 'd-1', data: d } })
  assert.equal(pub.status, 200, JSON.stringify(pub.body))
  assert.match(pub.body.url, /\/jasur-madina$/)

  const res = await fetch(`${srv.base}/jasur-madina`)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-security-policy'), /script-src 'nonce-/)
  assert.match(res.headers.get('x-robots-tag'), /noindex/)
  const html = await res.text()
  assert.match(html, /Jasur &lt;b&gt;/)
  assert.ok(html.includes(up.body.url) && html.includes(au.body.url))
  assert.equal((await fetch(`${srv.base}/Jasur-Madina`, { redirect: 'manual' })).status, 301)
  assert.equal((await fetch(`${srv.base}/yoq-sahifa`)).status, 404)

  const guest = await fetch(`${srv.base}/api/v1/i/jasur-madina/rsvp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Aziz', answer: 'yes', guests: 3, note: 'Tabriklaymiz' }),
  })
  assert.equal(guest.status, 200)
  await fetch(`${srv.base}/api/v1/i/jasur-madina/rsvp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Vali', answer: 'no' }) })

  const list = (await c.req('GET', '/api/v1/invites/jasur-madina/rsvps')).body.rsvps
  assert.equal(list.length, 2)
  const page = (await c.req('GET', '/api/v1/invites/design/d-1')).body.page
  assert.deepEqual(page.rsvp, { answers: 2, yes: 1, guests: 3 })
  assert.equal(page.views, 1)

  // the address belongs to its owner
  const { c: other } = await member(200)
  assert.equal((await other.req('PUT', '/api/v1/invites/jasur-madina', { json: { designId: 'x', data: d } })).status, 409)
  assert.equal((await other.req('GET', '/api/v1/invites/jasur-madina/rsvps')).status, 404)

  assert.equal((await c.req('DELETE', '/api/v1/invites/jasur-madina')).status, 200)
  assert.equal((await fetch(`${srv.base}/jasur-madina`)).status, 404)
})
