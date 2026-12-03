// POST /files/handoff: a file made in the browser, parked under a short signed https link for the
// Telegram Mini App (WebApp.downloadFile can't take a blob).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { client, startServer } from './helpers.js'

let srv
let c

before(async () => {
  srv = await startServer()
  c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
})

after(() => srv.close())

const handoff = (data, name, type = 'application/pdf', who = c) => {
  const form = new FormData()
  form.append('file', new Blob([data], { type }), name)
  return who.req('POST', '/api/v1/files/handoff', { form })
}

describe('file hand-off', () => {
  test('stores the bytes and serves them back as a download under the given name', async () => {
    const bytes = Buffer.from('%PDF-1.7\nqalam hand-off test\n%%EOF')
    const res = await handoff(bytes, 'Taqdimot — şaxsiy.pdf')
    assert.equal(res.status, 201)
    assert.match(res.body.url, /^\/api\/v1\/files\/handoff\/[A-Za-z0-9_-]{22}\?/)
    assert.equal(res.body.size, bytes.length)

    const got = await fetch(srv.base + res.body.url)
    assert.equal(got.status, 200)
    assert.equal(got.headers.get('content-type'), 'application/pdf')
    const cd = got.headers.get('content-disposition')
    assert.match(cd, /^attachment;/)
    assert.match(cd, /filename\*=UTF-8''Taqdimot%20%E2%80%94%20%C5%9Faxsiy\.pdf/)
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), bytes)
    // Telegram Web fetches the file from web.telegram.org (WebApp.downloadFile)
    assert.equal(got.headers.get('access-control-allow-origin'), 'https://web.telegram.org')
  })

  test('the link needs no session but rejects a changed name, type or signature', async () => {
    const { body } = await handoff(Buffer.from('hello'), 'a.txt', 'text/plain')
    const url = new URL(srv.base + body.url)
    for (const [k, v] of [
      ['name', 'b.txt'],
      ['type', 'text/html'],
      ['sig', 'x'.repeat(43)],
      ['exp', String(Date.now() - 1000)],
    ]) {
      const bad = new URL(url)
      bad.searchParams.set(k, v)
      assert.equal((await fetch(bad)).status, 404, `tampered ${k}`)
    }
    assert.equal((await fetch(url)).status, 200)
  })

  test('an odd MIME type is served as a plain download, never as a page', async () => {
    const { body } = await handoff(Buffer.from('<script>alert(1)</script>'), 'x.html', 'text/html; charset=utf-8')
    const got = await fetch(srv.base + body.url)
    assert.equal(got.headers.get('content-type'), 'application/octet-stream')
    assert.match(got.headers.get('content-security-policy'), /sandbox/)
  })

  test('needs a session to upload', async () => {
    const anon = client(srv.base)
    const res = await handoff(Buffer.from('x'), 'a.pdf', 'application/pdf', anon)
    assert.equal(res.status, 401)
  })
})
