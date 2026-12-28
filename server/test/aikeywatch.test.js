import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CREDIT_ALARM_TEXT, createAiKeyWatch, KEY_ALARM_TEXT, KEY_OK_TEXT } from '../src/lib/aiKeyWatch.js'

const tick = () => new Promise((r) => setTimeout(r, 0))

function memoryStore() {
  const s = { value: null, load: async () => s.value, save: async (v) => { s.value = v } }
  return s
}

test('ai key watch: one alarm, a reminder after 3 hours, and "works again"', async () => {
  let now = 1_000
  const told = []
  const w = createAiKeyWatch({ notify: (t) => told.push(t), now: () => now })
  w.rejected()
  w.rejected()
  await tick()
  assert.deepEqual(told, [KEY_ALARM_TEXT])
  now += 3 * 3600_000
  w.rejected()
  await tick()
  assert.equal(told.length, 2)
  w.accepted()
  w.accepted()
  await tick()
  assert.deepEqual(told.slice(2), [KEY_OK_TEXT])
  assert.equal(w.refused, false)
})

test('ai key watch: a restart remembers the refused key and says when the new one works', async () => {
  const store = memoryStore()
  let now = 10_000
  const a = createAiKeyWatch({ now: () => now })
  await a.init({ store, notify: () => {} })
  a.rejected()
  await tick()
  assert.deepEqual(store.value, { refused: true, alarmedAt: 10_000, problem: 'key' })

  // restarted an hour later with the same bad key: no second alarm yet
  now += 3600_000
  const toldB = []
  const b = createAiKeyWatch({ now: () => now })
  await b.init({ store, notify: (t) => toldB.push(t) })
  b.rejected()
  await tick()
  assert.deepEqual(toldB, [])

  // restarted with a new key: "works again", once
  const toldC = []
  const c = createAiKeyWatch({ now: () => now })
  await c.init({ store, notify: (t) => toldC.push(t) })
  assert.equal(await c.check('k', async () => new Response('{}', { status: 200 })), 'ok')
  await tick()
  assert.deepEqual(toldC, [KEY_OK_TEXT])
  assert.deepEqual(store.value, { refused: false, alarmedAt: 0, problem: null })

  // an ordinary restart says nothing
  const toldD = []
  const d = createAiKeyWatch({ now: () => now })
  await d.init({ store, notify: (t) => toldD.push(t) })
  await d.check('k', async () => new Response('{}', { status: 200 }))
  await tick()
  assert.deepEqual(toldD, [])
})

test('ai key watch: the SDK fetch sees Anthropic answers only; 403, 500 and network errors are not "refused"', async () => {
  const told = []
  const w = createAiKeyWatch({ notify: (t) => told.push(t) })
  const real = globalThis.fetch
  let status = 401
  globalThis.fetch = async () => new Response('{}', { status })
  try {
    await w.fetch('https://example.com/x')
    assert.equal(w.refused, false)
    await w.fetch('https://api.anthropic.com/v1/messages', { method: 'POST' })
    assert.equal(w.refused, true)
    status = 200
    await w.fetch(new Request('https://api.anthropic.com/v1/messages'))
    assert.equal(w.refused, false)
    status = 403
    await w.fetch('https://api.anthropic.com/v1/messages')
    assert.equal(w.refused, false)
  } finally {
    globalThis.fetch = real
  }
  assert.equal(await w.check('k', async () => new Response('{}', { status: 500 })), 'unknown')
  assert.equal(await w.check('k', async () => { throw new TypeError('fetch failed') }), 'unknown')
  assert.equal(w.refused, false)
})

test('ai key watch: credit that ran out — its own alarm, not cleared by listing models, cleared by a real answer', async () => {
  const told = []
  const store = memoryStore()
  const w = createAiKeyWatch()
  await w.init({ store, notify: (t) => told.push(t) })
  const real = globalThis.fetch
  let res = () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } }), { status: 400 })
  globalThis.fetch = async () => res()
  try {
    const r = await w.fetch('https://api.anthropic.com/v1/messages', { method: 'POST' })
    assert.equal(r.status, 400)
    assert.match(await r.text(), /credit balance/) // the SDK still reads the whole answer
    await tick()
    assert.equal(w.problem, 'credit')
    assert.deepEqual(told, [CREDIT_ALARM_TEXT])
    assert.equal(store.value.problem, 'credit')

    // an ordinary bad request is not about money
    res = () => new Response('{"type":"error","error":{"type":"invalid_request_error","message":"messages: field required"}}', { status: 400 })
    await w.fetch('https://api.anthropic.com/v1/messages')
    // listing models works without credit: no false "works again"
    res = () => new Response('{}', { status: 200 })
    await w.fetch('https://api.anthropic.com/v1/models?limit=1')
    assert.equal(await w.check('k', async () => new Response('{}', { status: 200 })), 'ok')
    await tick()
    assert.equal(w.problem, 'credit')
    assert.equal(told.length, 1)

    // a real answer clears it
    await w.fetch('https://api.anthropic.com/v1/messages')
    await tick()
    assert.equal(w.problem, null)
    assert.deepEqual(told.slice(1), [KEY_OK_TEXT])
  } finally {
    globalThis.fetch = real
  }
})

test('ai key watch: an old saved state (key only) still loads', async () => {
  const w = createAiKeyWatch()
  await w.init({ store: { load: async () => ({ refused: true, alarmedAt: 1 }), save: async () => {} } })
  assert.equal(w.problem, 'key')
  assert.equal(w.refused, true)
})
