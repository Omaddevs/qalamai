import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { after, before, test } from 'node:test'
import { aiKeyWatch } from '../src/lib/aiKeyWatch.js'
import { costOfMessage, costOfUsage } from '../src/lib/aiMeter.js'
import { startServer } from './helpers.js'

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
    return { status: res.status, body: await res.json().catch(() => null) }
  }
}

const settle = () => new Promise((r) => setTimeout(r, 50))

test('ai meter: prices tokens, cache and fallback iterations', () => {
  // Opus 5.5: $4 in, $20 out, $0.20 cache read; 5-minute cache write = 1.25 × input
  const c = costOfUsage('claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 })
  assert.equal(c.micros, (4 + 2 + 0.2 + 5) * 1e6)
  // a 1-hour cache write is 2 × input
  assert.equal(costOfUsage('claude-opus-5-5', { cache_creation_input_tokens: 1_000_000, cache_creation: { ephemeral_1h_input_tokens: 1_000_000 } }).micros, 8e6)
  // Haiku 5.5 over 100K prompt tokens: the long-prompt price
  assert.equal(costOfUsage('claude-haiku-5-5', { input_tokens: 200_000 }).micros, 0.1e6)
  assert.equal(costOfUsage('claude-haiku-5-5', { input_tokens: 50_000, output_tokens: 10_000 }).micros, 5000 + 5000)
  // fallbacks: each model that ran at its own price
  const m = costOfMessage({
    model: 'claude-opus-4-8',
    usage: {
      input_tokens: 0,
      output_tokens: 0,
      iterations: [
        { type: 'message', model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 0 },
        { type: 'fallback_message', model: 'claude-opus-4-8', input_tokens: 1000, output_tokens: 1000 },
      ],
    },
  })
  assert.equal(m.micros, 4000 + 5000 + 25000)
  assert.equal(costOfUsage('mystery-model', { input_tokens: 10 }).known, false)
})

test('admin «AI balans»: balance typed once, every metered call subtracts it', async () => {
  const a = adminClient()
  assert.equal((await a('GET', '/api/v1/admin/ai-balance')).status, 401)
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 200)

  let r = await a('GET', '/api/v1/admin/ai-balance')
  assert.equal(r.status, 200)
  assert.equal(r.body.anchor, null)
  assert.equal(r.body.remaining, null)
  assert.equal(r.body.official.connected, false)

  r = await a('PUT', '/api/v1/admin/ai-balance', { usd: 4.97 })
  assert.equal(r.status, 200)
  assert.equal(r.body.anchor.usd, 4.97)
  assert.equal(r.body.remaining, 4.97)
  assert.equal((await a('PUT', '/api/v1/admin/ai-balance', { usd: -1 })).status, 400)

  // a fake Anthropic client run through the meter: one create, one stream that ends, one stopped
  const meter = srv.app.ctx.aiMeter
  const seen = []
  meter.events.on('usage', (row) => seen.push(row))
  const streams = []
  const fake = {
    messages: {
      create: async (p) => ({ model: p.model, usage: { input_tokens: 10_000, output_tokens: 2_000 } }),
      stream: (p) => {
        const s = new EventEmitter()
        s.model = p.model
        streams.push(s)
        return s
      },
    },
    beta: { messages: { create: async () => ({}), stream: () => new EventEmitter() } },
  }
  meter.client(fake, 'ai')
  await meter.tag('brief', () => fake.messages.create({ model: 'claude-haiku-5-5' }))()

  const done = meter.tag('deck', () => fake.messages.stream({ model: 'claude-opus-5-5' }))()
  done.emit('streamEvent', {}, { model: 'claude-opus-5-5', usage: { input_tokens: 100_000, output_tokens: 0 } })
  done.emit('finalMessage', { model: 'claude-opus-5-5', usage: { input_tokens: 100_000, output_tokens: 50_000 } })
  done.emit('end')
  done.emit('end') // counted once

  const stopped = fake.messages.stream({ model: 'claude-opus-5-5' })
  stopped.emit('streamEvent', {}, { model: 'claude-opus-5-5', usage: { input_tokens: 10_000, output_tokens: 500 } })
  stopped.emit('end')
  await settle()

  assert.deepEqual(
    seen.map((s) => [s.source, s.model, s.costMicros, s.ok]),
    [
      ['brief', 'claude-haiku-5-5', 1000 + 1000, true],
      ['deck', 'claude-opus-5-5', 400_000 + 1_000_000, true],
      ['ai', 'claude-opus-5-5', 40_000 + 10_000, false],
    ],
  )

  r = await a('GET', '/api/v1/admin/ai-balance')
  const spent = (2000 + 1_400_000 + 50_000) / 1e6
  assert.equal(r.body.spentSinceAnchor.calls, 3)
  assert.equal(r.body.spentSinceAnchor.usd, spent)
  assert.equal(r.body.remaining, Math.round((4.97 - spent) * 1e6) / 1e6)
  assert.equal(r.body.today.calls, 3)
  assert.equal(r.body.recent[0].source, 'ai')
  assert.equal(r.body.bySource[0].source, 'deck')
  assert.equal(r.body.byModel[0].model, 'claude-opus-5-5')

  // a new balance after a top-up starts the count again
  r = await a('PUT', '/api/v1/admin/ai-balance', { usd: 20 })
  assert.equal(r.body.remaining, 20)
  assert.equal(r.body.spentSinceAnchor.calls, 0)
})

test('admin «AI balans» says when Anthropic refuses the key or the balance is spent', async () => {
  const a = adminClient()
  assert.equal((await a('POST', '/api/v1/admin/login', { password: 'Boshlangich-123' })).status, 200)
  assert.equal((await a('GET', '/api/v1/admin/ai-balance')).body.aiProblem, null)
  aiKeyWatch.outOfCredit()
  try {
    assert.equal((await a('GET', '/api/v1/admin/ai-balance')).body.aiProblem, 'credit')
  } finally {
    aiKeyWatch.accepted()
  }
  assert.equal((await a('GET', '/api/v1/admin/ai-balance')).body.aiProblem, null)
})
