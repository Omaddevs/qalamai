// «Qöl yozuvi → Word»: the block checks (pure functions) and the endpoint against a stand-in for the
// Anthropic API (ANTHROPIC_BASE_URL), so no real model is called and nothing is spent.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { client, startServer } from './helpers.js'
import { HW_SYSTEM, cleanBlock, hwContent, unsureCount } from '../src/modules/ai/handwriting.js'
import { COIN_COSTS } from '../../shared/coins.js'

describe('cleanBlock', () => {
  test('keeps headings, paragraphs, lists, tables and formulas; joins stray whitespace', () => {
    assert.deepEqual(cleanBlock({ t: 'h1', x: '  1-maʼruza.\n Kirish ' }), { t: 'h1', x: '1-maʼruza. Kirish' })
    assert.deepEqual(cleanBlock({ t: 'p', x: 'Imzo', a: 'right' }), { t: 'p', x: 'Imzo', a: 'right' })
    assert.deepEqual(cleanBlock({ t: 'p', x: 'Matn', a: 'justify' }), { t: 'p', x: 'Matn' })
    assert.deepEqual(cleanBlock({ t: 'ol', x: ['bir', '', 'ikki'], start: 3 }), { t: 'ol', x: ['bir', 'ikki'], start: 3 })
    assert.deepEqual(cleanBlock({ t: 'ul', x: ['a'], start: 3 }), { t: 'ul', x: ['a'] })
    assert.deepEqual(cleanBlock({ t: 'table', x: [['Yil', 'Soni'], ['2024'], ['', '']] }), { t: 'table', x: [['Yil', 'Soni'], ['2024', '']] })
    assert.deepEqual(cleanBlock({ t: 'math', x: 'E = mc^{2}' }), { t: 'math', x: 'E = mc^{2}' })
    assert.deepEqual(cleanBlock({ t: 'page', n: 2 }), { t: 'page', n: 2 })
    assert.deepEqual(cleanBlock({ t: 'end', title: 'Fizika', lang: 'uz' }), { t: 'end', title: 'Fizika', lang: 'uz' })
  })

  test('drops what is not a block', () => {
    for (const bad of [null, 'text', { t: 'script', x: 'x' }, { t: 'p', x: '   ' }, { t: 'ul', x: [] }, { t: 'table', x: 'a' }, { t: 'page', n: 1 }]) {
      assert.equal(cleanBlock(bad), null, JSON.stringify(bad))
    }
  })

  test('unsure words are counted in every kind of block', () => {
    assert.equal(unsureCount({ t: 'p', x: 'Bu ⟦tahlil⟧ va ⟦natija⟧' }), 2)
    assert.equal(unsureCount({ t: 'table', x: [['⟦a⟧', 'b']] }), 1)
    assert.equal(unsureCount({ t: 'p', x: 'aniq' }), 0)
  })

  test('the prompt sends the photos in order with the mode and the note', () => {
    const images = [{ media: 'image/jpeg', data: 'AAA' }, { media: 'image/png', data: 'BBB' }]
    const c = hwContent({ images, mode: 'exact', note: 'Fizika' })
    assert.deepEqual(c.filter((x) => x.type === 'image').map((x) => x.source.data), ['AAA', 'BBB'])
    assert.equal(c[0].text, 'Page 1 of 2:')
    const task = c.at(-1).text
    assert.match(task, /exact copy/)
    assert.match(task, /Fizika/)
    assert.match(hwContent({ images, mode: 'pro' }).at(-1).text, /professional/)
    assert.match(HW_SYSTEM, /⟦/)
    assert.match(HW_SYSTEM, /never change the alphabet/)
  })
})

/* ───────── the endpoint, with a stand-in for the Anthropic API ───────── */

let answer = '' // what the stand-in model "writes"
const asked = []
const fake = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    asked.push(JSON.parse(body))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-test-ocr', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    // in small pieces, so lines arrive split the way a real stream splits them
    for (let i = 0; i < answer.length; i += 7) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: answer.slice(i, i + 7) } })
    ev('content_block_stop', { index: 0 })
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } })
    ev('message_stop', {})
    res.end()
  })
})

let srv
before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  Object.assign(process.env, {
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`,
    AI_OCR_MODEL: 'claude-test-ocr',
  })
  srv = await startServer()
})
after(async () => {
  await srv?.close()
  fake.close()
})

async function member(coins = 100) {
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const login = `u${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name: 'Test' } })
  await srv.app.ctx.coins.credit(r.body.user.id, coins, { item: 'test', ref: `top-${r.body.user.id}` })
  return c
}

const photo = { media: 'image/jpeg', data: 'A'.repeat(400) }

async function read(c, json) {
  const res = await fetch(`${srv.base}/api/v1/ai/handwriting`, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(json),
  })
  const text = await res.text()
  return { status: res.status, events: res.ok ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [], body: res.ok ? null : JSON.parse(text) }
}

const balance = async (c) => (await c.req('GET', '/api/v1/coins')).body.balance

describe('POST /ai/handwriting', () => {
  test('streams the blocks, charges per page and uses the vision model', async () => {
    const c = await member()
    const before = await balance(c)
    answer = [
      '{"t":"h1","x":"1-maʼruza. Kirish"}',
      '{"t":"p","x":"Iqtisodiyot — **xöjalik** yuritiş ⟦tizimi⟧."}',
      'not json',
      '{"t":"page","n":2}',
      '{"t":"ol","x":["Talab","Taklif"]}',
      '{"t":"end","title":"Iqtisodiyot asoslari","lang":"uz"}',
    ].join('\n')
    const r = await read(c, { ref: 'hw-test-0001', images: [photo, photo], mode: 'pro', note: 'Iqtisodiyot' })
    assert.equal(r.status, 200)
    const blocks = r.events.filter((e) => e.type === 'block').map((e) => e.block)
    assert.deepEqual(blocks.map((b) => b.t), ['h1', 'p', 'page', 'ol'])
    const done = r.events.find((e) => e.type === 'done')
    assert.deepEqual({ title: done.title, lang: done.lang, unsure: done.unsure, blocks: done.blocks }, { title: 'Iqtisodiyot asoslari', lang: 'uz', unsure: 1, blocks: 3 })
    assert.equal(await balance(c), before - 2 * COIN_COSTS.qolyozma.cost)

    const sent = asked.at(-1)
    assert.equal(sent.model, 'claude-test-ocr')
    assert.equal(sent.messages[0].content.filter((x) => x.type === 'image').length, 2)
    assert.match(sent.messages[0].content.at(-1).text, /Iqtisodiyot/)
  })

  test('nothing readable: an error line and the coins come back', async () => {
    const c = await member()
    const before = await balance(c)
    answer = '{"t":"end","title":"","lang":""}'
    const r = await read(c, { ref: 'hw-test-0002', images: [photo] })
    const err = r.events.find((e) => e.type === 'error')
    assert.equal(err.code, 'AI_EMPTY')
    assert.equal(await balance(c), before)
  })

  test('refuses what is not a photo, too many pages, and a short balance', async () => {
    const c = await member()
    assert.equal((await read(c, { ref: 'hw-test-0003', images: [{ media: 'image/gif', data: 'A'.repeat(400) }] })).status, 400)
    assert.equal((await read(c, { ref: 'hw-test-0004', images: Array(11).fill(photo) })).status, 400)
    assert.equal((await read(c, { ref: 'hw-test-0005', images: [{ media: 'image/jpeg', data: '<script>'.repeat(20) }] })).status, 400)
    const poor = await member(0)
    const r = await read(poor, { ref: 'hw-test-0006', images: Array(10).fill(photo) })
    assert.equal(r.status, 402)
    assert.equal(r.body.error.code, 'NOT_ENOUGH_COINS')
  })
})
