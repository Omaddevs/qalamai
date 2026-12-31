import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createErrorAlarm, fingerprint, MAX_PER_HOUR, REPEAT_MS, shortStack } from '../src/lib/errorAlarm.js'

const settle = () => new Promise((r) => setTimeout(r, 5))

test('error alarm: first time at once, repeats counted, summary an hour later', async () => {
  let now = 1_000
  const told = []
  const a = createErrorAlarm({ notify: (t) => told.push(t), now: () => now })
  const err = new Error('relation "x" does not exist')
  a.fromLog([{ err, method: 'GET', url: '/api/v1/files/123', userId: 'u1' }, 'unhandled error'], 50, { reqId: 'ab12' })
  await settle()
  assert.equal(told.length, 1)
  assert.match(told[0], /Server xatosi/)
  assert.match(told[0], /unhandled error/)
  assert.match(told[0], /relation "x" does not exist/)
  assert.match(told[0], /GET \/api\/v1\/files\/123/)
  assert.match(told[0], /req ab12/)
  // same error, other id in the url text → still the same, only counted
  for (let i = 0; i < 5; i++) a.fromLog([{ err: new Error('relation "x" does not exist') }, 'unhandled error'], 50)
  await settle()
  assert.equal(told.length, 1)
  a.tick()
  await settle()
  assert.equal(told.length, 1)
  now += REPEAT_MS
  a.tick()
  await settle()
  assert.equal(told.length, 2)
  assert.match(told[1], /<b>5<\/b> marta/)
})

test('error alarm: alarm:false lines and HTML in messages', async () => {
  const told = []
  const a = createErrorAlarm({ notify: (t) => told.push(t) })
  a.fromLog([{ alarm: false }, 'already told'], 50)
  a.report({ source: 'ui', title: 'x <b> & y', where: '/#home' })
  await settle()
  assert.equal(told.length, 1)
  assert.match(told[0], /Brauzer xatosi/)
  assert.match(told[0], /x &lt;b&gt; &amp; y/)
})

test('error alarm: at most MAX_PER_HOUR messages, then one summary of the rest', async () => {
  let now = 0
  const told = []
  const a = createErrorAlarm({ notify: (t) => told.push(t), now: () => now })
  for (let i = 0; i < MAX_PER_HOUR + 7; i++) a.report({ title: `different error ${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${'abcdefghijklmnopqrstuvwxyz'[Math.floor(i / 26)]}` })
  await settle()
  assert.equal(told.length, MAX_PER_HOUR)
  now += REPEAT_MS
  a.tick()
  await settle()
  assert.ok(told.some((t) => /yana 7 ta xato/.test(t)))
})

test('error alarm: a failing notify never throws, crash is "fatal"', async () => {
  const a = createErrorAlarm({ notify: async () => { throw new Error('telegram down') } })
  a.fromLog([{ err: new Error('boom') }, 'uncaughtException'], 60)
  await a.flush(100)
  const told = []
  a.notify = (t) => told.push(t)
  a.fromLog([new Error('kaput')], 60)
  await a.flush(100)
  assert.match(told[0], /qulab tuşdi/)
})

test('error alarm: fingerprint ignores numbers and ids, stack keeps own frames', () => {
  assert.equal(fingerprint('server', 'job 12 failed', 'id 3f2a9c1e-1111-2222-3333-444455556666'), fingerprint('server', 'job 99 failed', 'id 0b2a9c1e-1111-2222-3333-444455556666'))
  const st = 'Error: x\n    at a (/app/node_modules/pg/index.js:1:1)\n    at b (/app/src/modules/files/service.js:10:5)'
  assert.equal(shortStack(st), '(src/modules/files/service.js:10:5)'.replace('(', 'at b ('))
})

test('browser errors from in-app browser / extension scripts are not ours', async () => {
  const { foreignStack } = await import('../src/modules/admin/routes.js')
  const iab = 'at sendDataToNative (iabjs://navigation_performance_logger_android:1:11722)\nat iabjs://navigation_performance_logger_android:1:20806'
  assert.equal(foreignStack(iab), true)
  assert.equal(foreignStack('at x (chrome-extension://abc/content.js:1:2)'), true)
  assert.equal(foreignStack('at a (https://qalamai.uz/assets/index-Bk.js:1:2)\nat iabjs://x:1:1'), false)
  assert.equal(foreignStack('f@https://qalamai.uz/assets/App-x.js:3:4'), false)
  assert.equal(foreignStack(''), false)
})
