// Invitation media in Cloudflare R2: SigV4 signing (AWS's own published example), the signed upload
// address, pages that name R2 files, and old local addresses sent on to R2. No network calls to R2.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, startServer } from './helpers.js'
import { createR2 } from '../src/lib/r2.js'
import { INVITE_TEMPLATES, isInviteAudio, isInviteImage, normalizeInvite } from '../../shared/invite.js'

const PUBLIC = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev'
let srv
before(async () => {
  Object.assign(process.env, {
    R2_ACCOUNT_ID: 'acc123',
    R2_ACCESS_KEY_ID: 'AKIDEXAMPLE',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'qalamai-media',
    R2_PUBLIC_URL: `${PUBLIC}/`,
  })
  srv = await startServer()
})
after(() => srv.close())

test('SigV4 presigning matches the AWS documentation example', () => {
  const r2 = createR2({
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    bucket: 'examplebucket',
    host: 'examplebucket.s3.amazonaws.com',
    region: 'us-east-1',
    pathStyle: false,
  })
  const url = new URL(r2.presign('GET', 'test.txt', { expires: 86400, now: new Date('2013-05-24T00:00:00Z') }))
  assert.equal(url.searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404')
})

test('the browser gets a signed R2 address with the size and type signed in', async () => {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const res = await c.req('POST', '/api/v1/invites/media/upload', { json: { type: 'image/webp', size: 123456 } })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const up = new URL(res.body.uploadUrl)
  assert.equal(up.host, 'acc123.r2.cloudflarestorage.com')
  assert.match(up.pathname, /^\/qalamai-media\/inv\/img_[A-Za-z0-9]{16}\.webp$/)
  assert.equal(up.searchParams.get('X-Amz-SignedHeaders'), 'content-length;content-type;host')
  assert.equal(res.body.url, `${PUBLIC}${up.pathname.replace('/qalamai-media', '')}`)
  assert.ok(isInviteImage(res.body.url))

  const song = await c.req('POST', '/api/v1/invites/media/upload', { json: { type: 'audio/mpeg', size: 5_000_000 } })
  assert.match(song.body.url, /\/inv\/aud_[A-Za-z0-9]{16}\.mp3$/)
  assert.ok(isInviteAudio(song.body.url))

  // too big, or not a picture / song
  assert.equal((await c.req('POST', '/api/v1/invites/media/upload', { json: { type: 'image/webp', size: 9_000_000 } })).status, 413)
  assert.equal((await c.req('POST', '/api/v1/invites/media/upload', { json: { type: 'audio/mpeg', size: 20_000_000 } })).status, 400)
  assert.equal((await c.req('POST', '/api/v1/invites/media/upload', { json: { type: 'text/html', size: 10 } })).status, 400)
})

test('pages keep R2 files of our bucket only, and allow them in their CSP', async () => {
  const d = structuredClone(INVITE_TEMPLATES[0].data)
  d.sections[0].photo = `${PUBLIC}/inv/img_AAAAAAAAAAAAAAAA.webp`
  d.music = { src: `${PUBLIC}/inv/aud_BBBBBBBBBBBBBBBB.mp3`, name: 'Song' }
  const clean = normalizeInvite(d)
  assert.equal(clean.sections[0].photo, d.sections[0].photo)
  assert.equal(clean.music.src, d.music.src)
  for (const bad of ['https://evil.r2.dev/inv/img_AAAAAAAAAAAAAAAA.webp', `${PUBLIC}/other/img_AAAAAAAAAAAAAAAA.webp`, 'http://media.qalamai.uz/inv/img_AAAAAAAAAAAAAAAA.webp']) {
    assert.equal(isInviteImage(bad), false, bad)
  }

  // publishing an address needs a registered account with coins (guests can't, since the 155-coin address)
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const reg = await c.req('POST', '/api/v1/auth/register', { json: { login: `r2${Date.now()}@test.uz`, password: 'parol12345', name: 'R2' } })
  assert.equal(reg.status, 200, JSON.stringify(reg.body))
  await srv.app.ctx.coins.credit(reg.body.user.id, 1000, { item: 'test', ref: `top-${reg.body.user.id}` })
  const pub = await c.req('PUT', '/api/v1/invites/r2-test-page', { json: { designId: 'dsg_r2', data: d } })
  assert.equal(pub.status, 200, JSON.stringify(pub.body))
  const page = await fetch(`${srv.base}/r2-test-page`)
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-security-policy'), /media-src 'self' https:\/\/\*\.r2\.dev/)
  const html = await page.text()
  assert.ok(html.includes(d.music.src))
  assert.match(html, new RegExp(`og:image" content="${PUBLIC.replace(/[./]/g, '\\$&')}/inv/img_`))
})

test('an old local address of a moved file is sent on to R2', async () => {
  const res = await fetch(`${srv.base}/api/v1/i/media/aud_CCCCCCCCCCCCCCCC.m4a`, { redirect: 'manual' })
  assert.equal(res.status, 301)
  assert.equal(res.headers.get('location'), `${PUBLIC}/inv/aud_CCCCCCCCCCCCCCCC.m4a`)
  assert.equal((await fetch(`${srv.base}/api/v1/i/media/not-a-file.exe`, { redirect: 'manual' })).status, 404)
})
