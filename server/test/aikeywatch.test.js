import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAiKeyWatch, KEY_ALARM_TEXT, KEY_OK_TEXT } from '../src/lib/aiKeyWatch.js'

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
  assert.deepEqual(store.value, { refused: true, alarmedAt: 10_000 })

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
  assert.deepEqual(store.value, { refused: false, alarmedAt: 0 })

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
