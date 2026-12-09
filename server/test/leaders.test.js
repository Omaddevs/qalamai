import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, startServer } from './helpers.js'
import { levelOf, periodRange, previousRange, shortName } from '../src/modules/leaders/service.js'

let srv
before(async () => {
  srv = await startServer()
})
after(() => srv.close())

async function member(name) {
  const c = client(srv.base)
  const login = `l${Math.random().toString(36).slice(2, 10)}@test.uz`
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login, password: 'parol12345', name } })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { c, user: r.body.user }
}
const makeDocs = async (c, n) => {
  for (let i = 0; i < n; i++) assert.equal((await c.req('POST', '/api/v1/documents', { json: { name: `Referat ${i}`, kind: 'Referat' } })).status, 201)
}

test('periods in Tashkent time, names, levels', () => {
  // Monday 2026-12-07 00:30 Tashkent = Sunday 19:30 UTC
  const w = periodRange('week', new Date('2026-12-06T19:30:00Z'))
  assert.equal(w.from.toISOString(), '2026-12-06T19:00:00.000Z')
  assert.equal(w.to.toISOString(), '2026-12-13T19:00:00.000Z')
  // Sunday 23:00 Tashkent still belongs to the week before
  assert.equal(periodRange('week', new Date('2026-12-06T18:00:00Z')).from.toISOString(), '2026-11-29T19:00:00.000Z')
  const m = periodRange('month', new Date('2026-11-30T19:30:00Z')) // 1 December 00:30 Tashkent
  assert.equal(m.from.toISOString(), '2026-11-30T19:00:00.000Z')
  assert.equal(m.to.toISOString(), '2026-12-31T19:00:00.000Z')
  assert.equal(previousRange('month', new Date('2026-12-09T10:00:00Z')).from.toISOString(), '2026-10-31T19:00:00.000Z')
  assert.equal(previousRange('all'), null)
  assert.equal(shortName('  aziz   karimov  '), 'aziz K.')
  assert.equal(shortName('Madina'), 'Madina')
  assert.equal(shortName(''), null)
  assert.equal(levelOf(0), 'new')
  assert.equal(levelOf(50), 'active')
  assert.equal(levelOf(3000), 'legend')
})

test('board: points, order, own line, short names, no ids', async () => {
  const a = await member('Aziz Karimov')
  const b = await member('Bobur Aliyev')
  const idle = await member('Sardor Toirov')
  await makeDocs(a.c, 3) // 9 points
  await makeDocs(b.c, 5) // 15 points

  const r = await a.c.req('GET', '/api/v1/leaders?period=week')
  assert.equal(r.status, 200, JSON.stringify(r.body))
  const names = r.body.top.map((x) => x.name)
  assert.ok(names.indexOf('Bobur A.') < names.indexOf('Aziz K.'))
  const bob = r.body.top.find((x) => x.name === 'Bobur A.')
  assert.equal(bob.works, 5)
  assert.equal(bob.points, 15)
  assert.equal(bob.me, false)
  assert.equal(r.body.me.me, true)
  assert.equal(r.body.me.points, 9)
  assert.equal(r.body.me.toNext, 7) // 15 − 9 + 1
  assert.ok(!JSON.stringify(r.body).includes(a.user.id))
  assert.ok(!names.includes('Sardor T.'))

  const mine = await idle.c.req('GET', '/api/v1/leaders?period=all')
  assert.equal(mine.body.me.rank, null)
  assert.equal(mine.body.me.toNext, null)

  // guests see the board without an own line
  const g = await client(srv.base).req('GET', '/api/v1/leaders?period=month')
  assert.equal(g.status, 200)
  assert.equal(g.body.me, null)
  assert.equal((await client(srv.base).req('GET', '/api/v1/leaders?period=year')).status, 400)
})

test('a day counts at most 10 works', async () => {
  const { c } = await member('Kamola Usmonova')
  await makeDocs(c, 12)
  // the board is cached for a minute: build a fresh one through the service
  const { createLeaders } = await import('../src/modules/leaders/service.js')
  const board = await createLeaders({ db: srv.app.ctx.db }).get('week', null)
  const k = board.top.find((x) => x.name === 'Kamola U.')
  assert.equal(k.works, 10)
  assert.equal(k.points, 30)
})

test('prizes: the top three with an AI work get coins once, with a notice', async () => {
  const { createLeaders, periodRange } = await import('../src/modules/leaders/service.js')
  const { c, user } = await member('Laylo Rasulova')
  const spent = await c.req('POST', '/api/v1/coins/spend', { json: { action: 'prezentatsiya', ref: 'prize-test-1' } })
  assert.equal(spent.status, 200, JSON.stringify(spent.body))
  await makeDocs(c, 2) // 10 + 6 = 16 points, and the only one here with an AI work
  const before = (await c.req('GET', '/api/v1/coins')).body.balance

  const { coins, notifier, promos, db } = srv.app.ctx
  const leaders = createLeaders({ db, coins, notifier, promos })
  // a week later: this week is "the period before"
  const later = new Date(periodRange('week').to.getTime() + 3_600_000)
  const paid = await leaders.settle('week', later)
  const mine = paid.find((w) => w.userId === user.id)
  assert.ok(mine, JSON.stringify(paid))
  assert.equal(mine.place, 1)
  assert.equal(mine.coins, 100)
  // people with no AI work (Kamola, 30 points) win nothing
  assert.equal(paid.length, 1)
  assert.equal((await c.req('GET', '/api/v1/coins')).body.balance, before + 100)

  // paid once, even when asked again or by a second instance
  assert.equal(await leaders.settle('week', later), null)
  assert.equal(await createLeaders({ db, coins, notifier, promos }).settle('week', later), null)
  assert.equal((await c.req('GET', '/api/v1/coins')).body.balance, before + 100)

  const notes = await c.req('GET', '/api/v1/notifications')
  const note = notes.body.items.find((n) => n.kind === 'leaders.prize')
  assert.equal(note.data.place, 1)
  assert.equal(note.data.coins, 100)

  // next week's page shows the winner with the prize; this week's board shows the prize that's coming
  const next = await leaders.get('week', user, later)
  assert.equal(next.winners[0].me, true)
  assert.equal(next.winners[0].prize, 100)
  const now = await leaders.get('week', user)
  assert.deepEqual(now.prizes, [100, 60, 30])
  assert.equal(now.me.prize, 100)
  assert.equal(now.top.find((x) => x.name === 'Kamola U.').prize, null)
})

test('prizes: switched off pays nothing; weeks before the launch are never paid', async () => {
  const { createLeaders } = await import('../src/modules/leaders/service.js')
  const { coins, notifier, promos, db } = srv.app.ctx
  const leaders = createLeaders({ db, coins, notifier, promos })
  assert.equal(await leaders.settle('week', new Date('2026-12-02T10:00:00Z')), null) // pays Nov 23–30: before launch
  const s = await promos.settings()
  await promos.save({ ...s, leaders: { ...s.leaders, enabled: false } })
  try {
    assert.equal(await leaders.settle('month', new Date(Date.now() + 40 * 86_400_000)), null)
    assert.equal((await leaders.get('month', null)).prizes, null)
  } finally {
    await promos.save(s)
  }
})
