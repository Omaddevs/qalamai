// /ai/fill charges a document by its pages (shared/coins.js docCost), with a stand-in for the
// Anthropic API (ANTHROPIC_BASE_URL), so no real model is called and nothing is spent.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { client, startServer } from './helpers.js'
import { docCost } from '../../shared/coins.js'

const asked = []
const fake = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    asked.push(JSON.parse(body))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    const text = `${JSON.stringify({ id: 0, p: [Array(2000).fill('matn').join(' ')] })}\n`
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-test', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } })
    ev('content_block_stop', { index: 0 })
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } })
    ev('message_stop', {})
    res.end()
  })
})

let srv
before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`, AI_MODEL: 'claude-test' })
  srv = await startServer()
})
after(async () => {
  await srv?.close()
  fake.close()
})

async function member(coins) {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `u${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Test' } })
  await srv.app.ctx.coins.credit(r.body.user.id, coins, { item: 'test', ref: `top-${r.body.user.id}` })
  return c
}
const balance = async (c) => (await c.req('GET', '/api/v1/coins')).body.balance
const fill = async (c, json) => {
  const res = await fetch(`${srv.base}/api/v1/ai/fill`, { method: 'POST', headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' }, body: JSON.stringify(json) })
  const text = await res.text()
  return res.ok ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : JSON.parse(text)
}

test('a document pays for the pages it is written to', async () => {
  const c = await member(500)
  const before = await balance(c)
  const events = await fill(c, { kind: 'Kurs işi', topic: 'Soliq tizimi', lang: 'uz', pages: 50, ref: 'fill-pages-0001', tasks: [{ id: 0, t: 'p', hint: 'chapter' }] })
  assert.ok(events.some((e) => e.type === 'done'), JSON.stringify(events.at(-1)))
  assert.equal(await balance(c), before - docCost('kurs-ishi', 50))
  assert.equal(docCost('kurs-ishi', 50), 317)
})

test('not enough coins for many pages: refused before writing', async () => {
  const c = await member(150) // 40 bonus + 150 = 190: enough for 30 pages, not for 50
  const r = await fill(c, { kind: 'Kurs işi', topic: 'Soliq tizimi', lang: 'uz', pages: 50, ref: 'fill-pages-0002', tasks: [{ id: 0, t: 'p', hint: 'chapter' }] })
  assert.equal(r.error?.code, 'NOT_ENOUGH_COINS')
})

test('a one-price document is written to its own small size, whatever pages the request names', async () => {
  const c = await member(200)
  const before = await balance(c)
  asked.length = 0
  const events = await fill(c, { kind: 'Biznes reja', topic: 'Nonvoyxona', lang: 'uz', pages: 120, ref: 'fill-pages-0003', tasks: [{ id: 0, t: 'p', hint: 'summary' }] })
  assert.ok(events.some((e) => e.type === 'done'))
  assert.equal(await balance(c), before - docCost('biznes-reja'))
  assert.match(asked.at(-1).messages[0].content, /about 15 A4 pages/)
})
