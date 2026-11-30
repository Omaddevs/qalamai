// The private R2 bucket: payment receipts are kept there (nothing on this server) and the admin panel
// reads them back; scripts/r2-put.js stores the nightly backups. R2 is a local stand-in here.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { client, samplePng, startServer } from './helpers.js'

const objects = new Map() // "<bucket>/<key>" → { type, body }
const seen = []
let fake
let srv
let env

before(async () => {
  fake = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const signed = url.searchParams.has('X-Amz-Signature') || /^AWS4-HMAC-SHA256 Credential=AKID\//.test(req.headers.authorization ?? '')
    seen.push(`${req.method} ${url.pathname}`)
    if (!signed) return res.writeHead(403).end('unsigned')
    const name = decodeURIComponent(url.pathname.slice(1))
    if (req.method === 'PUT') {
      const chunks = []
      for await (const c of req) chunks.push(c)
      objects.set(name, { type: req.headers['content-type'], body: Buffer.concat(chunks) })
      return res.writeHead(200).end()
    }
    const o = objects.get(name)
    if (req.method === 'GET') return o ? res.writeHead(200, { 'content-type': o.type }).end(o.body) : res.writeHead(404).end()
    if (req.method === 'DELETE') return objects.delete(name), res.writeHead(204).end()
    res.writeHead(405).end()
  })
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  env = {
    ADMIN_PASSWORD: 'Boshlangich-123',
    R2_ACCOUNT_ID: 'acc',
    R2_ACCESS_KEY_ID: 'AKID',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'qalamai-media',
    R2_PUBLIC_URL: 'https://pub-0123456789abcdef0123456789abcdef.r2.dev',
    R2_PRIVATE_BUCKET: 'qalamai-private',
    R2_ENDPOINT: `http://127.0.0.1:${fake.address().port}`,
  }
  Object.assign(process.env, env)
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
    const res = await fetch(srv.base + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : undefined })
    for (const s of res.headers.getSetCookie()) if (s.startsWith('qalam_adm=')) cookie = s.split(';')[0]
    return { status: res.status, type: res.headers.get('content-type') ?? '', body: Buffer.from(await res.arrayBuffer()) }
  }
}

test('a receipt goes to the private bucket, not to this server, and the admin can open it', async () => {
  const a = adminClient()
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 200)
  assert.equal((await a('PUT', '/api/v1/admin/payment-cards', { humo: { number: '9860 1234 5678 9012', holder: 'Qalam AI', enabled: true } })).status, 200)

  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  await c.req('POST', '/api/v1/auth/register', { json: { login: `r${Date.now()}@test.uz`, password: 'parol12345', name: 'Xaridor' } })
  const png = await samplePng()
  const form = new FormData()
  form.append('coins', '50')
  form.append('method', 'humo')
  form.append('receipt', new Blob([png], { type: 'image/png' }), 'chek.png')
  const o = await c.req('POST', '/api/v1/payments/orders', { form })
  assert.equal(o.status, 201, JSON.stringify(o.body))

  const key = `qalamai-private/receipts/${o.body.order.id}.png`
  assert.ok(objects.has(key), [...objects.keys()].join())
  assert.equal(objects.get(key).type, 'image/png')
  assert.deepEqual(objects.get(key).body, Buffer.from(png))
  // nothing left on this server
  const local = await readdir(join(process.env.STORAGE_DIR, 'receipts')).catch(() => [])
  assert.deepEqual(local, [])
  assert.deepEqual((await readdir(join(process.env.STORAGE_DIR, '.tmp'))).filter((f) => f.startsWith('pay')), [])

  const rc = await a('GET', `/api/v1/admin/payments/${o.body.order.id}/receipt`)
  assert.equal(rc.status, 200)
  assert.equal(rc.type, 'image/png')
  assert.deepEqual(rc.body, Buffer.from(png))
  assert.match(seen.at(-1), /^GET \/qalamai-private\/receipts\//)
})

test('r2-put.js stores a backup in the private bucket', async () => {
  const run = (args, input) =>
    new Promise((resolve) => {
      const p = spawn(process.execPath, ['src/scripts/r2-put.js', ...args], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, ...env } })
      let err = ''
      p.stderr.on('data', (d) => (err += d))
      p.on('close', (code) => resolve({ code, err }))
      p.stdin.end(input)
    })
  const r = await run(['backups/db/test.sql.gz.enc'], Buffer.from('encrypted bytes'))
  assert.equal(r.code, 0, r.err)
  assert.equal(objects.get('qalamai-private/backups/db/test.sql.gz.enc').body.toString(), 'encrypted bytes')
  assert.equal((await run(['../escape'], Buffer.from('x'))).code, 1)
})
