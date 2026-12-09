// «Reyting» (leaderboard): who did the most on QalamAI this week, this month, all time.
// Points (⚡) come only from what the database already records, so nobody can type a score in:
//   AI            1 ⚡ for every coin spent on an AI action (not refunded): a coursework counts more than a slide
//   tölov         1 ⚡ for every BUY_COINS coins bought (card payments; demo purchases don't count)
//   döst          a friend who signed up through the link (rewarded), more when that friend makes a first
//                 AI work, most when the friend pays for the first time — fake accounts get only the first part
//   loyiha        a design / document made, at most WORK_DAY_CAP a day
//   vositalar     a file tool or alifbo run, at most TOOL_DAY_CAP a day
//   faollik       every day with an own action, and a bonus for each STREAK_DAYS days in a row
//   juma          taking the Friday gift
// Guests and blocked accounts are left out. Names are shortened ("Aziz K.") and ids never leave
// the server. A board is computed once per period and kept for TTL, so the page costs few queries.
//
// Reyting sovğasi: when a week or a month ends, its top three get coins (amounts and the switch are in
// the admin's «Aksiyalar» settings). Only people with at least one AI work in that period can win, so
// a pile of empty projects can't take coins. A period is paid once: an admin_settings row
// `leaders:<period>:<first day>` is claimed first, and each coin row carries that key as its ref.
import { eq, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { avatarUrlOf } from '../../lib/avatars.js'

export const POINTS = { aiCoin: 1, buyCoins: 2, friend: 20, friendAi: 30, friendPay: 50, work: 3, tool: 1, day: 5, streak: 50, friday: 10 }
export const WORK_DAY_CAP = 10
export const TOOL_DAY_CAP = 20
export const STREAK_DAYS = 7
export const PERIODS = ['week', 'month', 'all']
/** Levels by all-time points: the badge next to a name. */
export const LEVELS = [
  { id: 'legend', min: 6000 },
  { id: 'master', min: 2000 },
  { id: 'pro', min: 500 },
  { id: 'active', min: 100 },
  { id: 'new', min: 0 },
]
const TOP = 50
const TTL = 60_000
const DAY = 86_400_000
const TZ = 5 * 3_600_000 // Asia/Tashkent, no daylight saving
const rowsOf = (r) => r.rows ?? r
/** Prizes are paid for periods that end after the prize went live (not for weeks before it). */
export const PRIZES_FROM = new Date('2026-12-06T19:00:00Z') // Monday 7 December, Tashkent
const SETTLE_EVERY = 3_600_000
const dayKey = (d) => new Date(d.getTime() + TZ).toISOString().slice(0, 10)
/** Who can win coins: at least one AI work in the period. */
const eligible = (rows) => rows.filter((r) => r.ai > 0)

export const levelOf = (points) => LEVELS.find((l) => points >= l.min).id

/** [from, to) of a period in Tashkent time, as UTC instants (from is null for "all"). */
export function periodRange(period, now = new Date()) {
  const local = new Date(now.getTime() + TZ)
  if (period === 'week') {
    const back = (local.getUTCDay() + 6) % 7 // days since Monday
    const from = Math.floor(local.getTime() / DAY) * DAY - back * DAY - TZ
    return { from: new Date(from), to: new Date(from + 7 * DAY) }
  }
  if (period === 'month') {
    const y = local.getUTCFullYear()
    const m = local.getUTCMonth()
    return { from: new Date(Date.UTC(y, m, 1) - TZ), to: new Date(Date.UTC(y, m + 1, 1) - TZ) }
  }
  return { from: null, to: null }
}

/** The period just before this one (for "last week's winners"). */
export function previousRange(period, now = new Date()) {
  const { from } = periodRange(period, now)
  return from ? periodRange(period, new Date(from.getTime() - 1)) : null
}

/** "Aziz Karimov" → "Aziz K."; empty → null (the page shows its own word). */
export function shortName(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return null
  const first = parts[0].slice(0, 24)
  return parts[1] ? `${first} ${[...parts[1]][0].toUpperCase()}.` : first
}

/** Lengths of the runs of consecutive days in a sorted list of 'YYYY-MM-DD'. */
export function streakRuns(days) {
  const runs = []
  let prev = null
  for (const d of days) {
    const t = Date.parse(`${d}T00:00:00Z`)
    if (prev !== null && t - prev === DAY) runs[runs.length - 1]++
    else runs.push(1)
    prev = t
  }
  return runs
}

/** Days in a row up to today (or yesterday, when today has nothing yet), Tashkent time. */
export function currentStreak(days, now = new Date()) {
  const set = new Set(days)
  const today = Date.parse(`${dayKey(now)}T00:00:00Z`)
  let t = set.has(dayKey(now)) ? today : today - DAY
  let n = 0
  while (set.has(new Date(t).toISOString().slice(0, 10))) {
    n++
    t -= DAY
  }
  return n
}

export function createLeaders({ db, coins = null, notifier = null, promos = null, log = null }) {
  const cache = new Map()
  const prizeSettings = async () => (promos ? (await promos.settings()).leaders : null)

  /** Every user with points in [from, to), best first. */
  async function compute(from, to) {
    const inRange = (col) =>
      from ? sql`${sql.raw(col)} >= ${from.toISOString()} AND ${sql.raw(col)} < ${to.toISOString()}` : sql`TRUE`
    const day = (col) => sql.raw(`to_char((${col} AT TIME ZONE 'UTC') + interval '5 hours', 'YYYY-MM-DD')`)
    const q = async (query) => rowsOf(await db.execute(query))
    const dayRange = from ? sql`u.day >= ${dayKey(from)} AND u.day < ${dayKey(to)}` : sql`TRUE`
    const notDemo = sql.raw(`coalesce(l.meta->>'demo', '') <> 'true'`)
    const [spend, buy, made, tools, friday, invited, friendAi, friendPay] = await Promise.all([
      q(sql`SELECT s.user_id, ${day('s.created_at')} AS d, count(*)::int AS n, sum(-s.delta)::int AS coins, max(s.created_at) AS last
        FROM coin_ledger s WHERE s.reason = 'spend' AND ${inRange('s.created_at')}
          AND NOT EXISTS (SELECT 1 FROM coin_ledger r WHERE r.user_id = s.user_id AND r.reason = 'refund' AND r.ref = 'refund:' || s.ref)
        GROUP BY 1, 2`),
      q(sql`SELECT l.user_id, ${day('l.created_at')} AS d, sum(l.delta)::int AS coins, max(l.created_at) AS last
        FROM coin_ledger l WHERE l.reason IN ('purchase', 'reversal') AND ${notDemo} AND ${inRange('l.created_at')} GROUP BY 1, 2`),
      q(sql`SELECT c.user_id, ${day('c.created_at')} AS d, count(*)::int AS n, max(c.created_at) AS last
        FROM creations c WHERE ${inRange('c.created_at')} GROUP BY 1, 2`),
      // browser runs (usage "tool:<id>", per day) and server runs (jobs)
      q(sql`SELECT user_id, d, sum(n)::int AS n FROM (
          SELECT u.user_id, u.day AS d, sum(u.count) AS n FROM usage u WHERE u.metric LIKE 'tool:%' AND ${dayRange} GROUP BY 1, 2
          UNION ALL
          SELECT j.user_id, ${day('j.created_at')} AS d, count(*) AS n FROM jobs j WHERE j.status = 'done' AND ${inRange('j.created_at')} GROUP BY 1, 2
        ) x GROUP BY 1, 2`),
      q(sql`SELECT l.user_id, ${day('l.created_at')} AS d, count(*)::int AS n, max(l.created_at) AS last
        FROM coin_ledger l WHERE l.reason = 'promo' AND l.item = 'friday' AND ${inRange('l.created_at')} GROUP BY 1, 2`),
      q(sql`SELECT f.referrer_id AS user_id, count(*)::int AS n FROM referrals f
        WHERE f.status = 'rewarded' AND ${inRange('f.created_at')} GROUP BY 1`),
      // a rewarded friend's first AI work / first payment ever, when it falls in the period
      q(sql`SELECT f.referrer_id AS user_id, count(*)::int AS n FROM referrals f
        JOIN (SELECT user_id, min(created_at) AS first FROM coin_ledger WHERE reason = 'spend' GROUP BY 1) x ON x.user_id = f.friend_id
        WHERE f.status = 'rewarded' AND ${inRange('x.first')} GROUP BY 1`),
      q(sql`SELECT f.referrer_id AS user_id, count(*)::int AS n FROM referrals f
        JOIN (SELECT l.user_id, min(l.created_at) AS first FROM coin_ledger l WHERE l.reason = 'purchase' AND ${notDemo} GROUP BY 1) x ON x.user_id = f.friend_id
        WHERE f.status = 'rewarded' AND ${inRange('x.first')} GROUP BY 1`),
    ])

    const acc = new Map()
    const of = (id) => {
      let a = acc.get(id)
      if (!a) acc.set(id, (a = { id, aiCount: 0, aiCoins: 0, buyCoins: 0, works: 0, tools: 0, friday: 0, friends: 0, friendAi: 0, friendPay: 0, days: new Set(), last: null }))
      return a
    }
    const seen = (a, d, last) => {
      a.days.add(d)
      if (last && (!a.last || new Date(last) > a.last)) a.last = new Date(last)
    }
    for (const r of spend) { const a = of(r.user_id); a.aiCount += Number(r.n); a.aiCoins += Number(r.coins); seen(a, r.d, r.last) }
    for (const r of buy) { const a = of(r.user_id); a.buyCoins += Number(r.coins); if (Number(r.coins) > 0) seen(a, r.d, r.last) }
    for (const r of made) { const a = of(r.user_id); a.works += Math.min(Number(r.n), WORK_DAY_CAP); seen(a, r.d, r.last) }
    for (const r of tools) { const a = of(r.user_id); a.tools += Math.min(Number(r.n), TOOL_DAY_CAP); seen(a, r.d, null) }
    for (const r of friday) { const a = of(r.user_id); a.friday += Number(r.n); seen(a, r.d, r.last) }
    for (const r of invited) of(r.user_id).friends += Number(r.n)
    for (const r of friendAi) of(r.user_id).friendAi += Number(r.n)
    for (const r of friendPay) of(r.user_id).friendPay += Number(r.n)

    const ids = [...acc.keys()]
    const people = ids.length
      ? await q(sql`SELECT id, name, avatar_key, avatar_at FROM users
          WHERE id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) AND NOT is_guest AND blocked_at IS NULL`)
      : []
    return people
      .map((u) => {
        const a = acc.get(u.id)
        const days = [...a.days].sort()
        const parts = {
          ai: a.aiCoins * POINTS.aiCoin,
          buy: Math.max(0, Math.floor(a.buyCoins / POINTS.buyCoins)),
          friends: a.friends * POINTS.friend + a.friendAi * POINTS.friendAi + a.friendPay * POINTS.friendPay,
          works: a.works * POINTS.work,
          tools: a.tools * POINTS.tool,
          days: days.length * POINTS.day,
          streak: streakRuns(days).reduce((n, run) => n + Math.floor(run / STREAK_DAYS), 0) * POINTS.streak,
          friday: a.friday * POINTS.friday,
        }
        return {
          id: u.id,
          name: shortName(u.name),
          avatarUrl: avatarUrlOf(u.id, u.avatar_key, u.avatar_at),
          ai: a.aiCount,
          works: a.works,
          friends: a.friends,
          activeDays: days.length,
          streakNow: currentStreak(days),
          parts,
          points: Object.values(parts).reduce((n, x) => n + x, 0),
          lastAt: a.last ? a.last.toISOString() : null,
        }
      })
      .filter((r) => r.points > 0)
      .sort((a, b) => b.points - a.points || String(a.lastAt).localeCompare(String(b.lastAt)) || a.id.localeCompare(b.id))
      .map((r, i) => ({ ...r, rank: i + 1 }))
  }

  /** A cached board for a key; concurrent callers share one computation. */
  function board(key, from, to) {
    const hit = cache.get(key)
    if (hit?.v && Date.now() - hit.t < TTL) return hit.v
    if (hit?.pending) return hit.pending
    const pending = compute(from, to)
      .then((v) => (cache.set(key, { t: Date.now(), v }), v))
      .catch((err) => (cache.delete(key), Promise.reject(err)))
    cache.set(key, { ...hit, pending })
    return pending
  }

  const pub = (r, levels, meId, prize = null) => ({
    rank: r.rank,
    name: r.name,
    avatarUrl: r.avatarUrl,
    ai: r.ai,
    works: r.works,
    friends: r.friends,
    points: r.points,
    lastAt: r.lastAt,
    level: levelOf(levels.get(r.id) ?? r.points),
    me: r.id === meId,
    prize,
    // what the points are made of (payments included) is shown only to the person themself
    ...(r.id === meId ? { parts: r.parts, activeDays: r.activeDays, streakNow: r.streakNow } : {}),
  })

  const paidKey = (period, from) => `leaders:${period}:${dayKey(from)}`

  /** Pay the top three of the period before this one, once. Returns the paid list (or null). */
  async function settle(period, now = new Date()) {
    const prev = previousRange(period, now)
    if (!prev || prev.to <= PRIZES_FROM || prev.to > now || !coins) return null
    const s = await prizeSettings()
    if (!s?.enabled) return null
    const key = paidKey(period, prev.from)
    const [done] = await db.select({ key: schema.adminSettings.key }).from(schema.adminSettings).where(eq(schema.adminSettings.key, key)).limit(1)
    if (done) return null
    const winners = eligible(await compute(prev.from, prev.to)).slice(0, 3)
    const paid = winners.map((w, i) => ({ userId: w.id, place: i + 1, coins: s[period][i] ?? 0 })).filter((w) => w.coins > 0)
    // claim the period first: a second request or server finds the row and pays nothing
    const claimed = await db
      .insert(schema.adminSettings)
      .values({ key, value: { paid, at: new Date().toISOString() }, updatedAt: new Date() })
      .onConflictDoNothing()
      .returning({ key: schema.adminSettings.key })
    if (!claimed.length) return null
    for (const w of paid) {
      try {
        const res = await coins.award(w.userId, w.coins, 'promo', { item: 'leaders', ref: key, meta: { period, place: w.place, from: dayKey(prev.from) } })
        if (!res.repeated) await notifier?.send(w.userId, 'leaders.prize', { coins: w.coins, balance: res.balance, place: w.place, period })
      } catch (err) {
        log?.warn({ err, key, userId: w.userId }, 'leaders: prize failed')
      }
    }
    if (paid.length) log?.info({ key, paid }, 'leaders: prizes paid')
    return paid
  }

  /** What was paid for the period starting at `from` (userId → coins), or null when nothing was. */
  async function paidFor(period, from) {
    const [row] = await db.select({ value: schema.adminSettings.value }).from(schema.adminSettings).where(eq(schema.adminSettings.key, paidKey(period, from))).limit(1)
    return row ? new Map((row.value?.paid ?? []).map((w) => [w.userId, w.coins])) : null
  }

  const settleAll = () =>
    Promise.all(['week', 'month'].map((p) => settle(p).catch((err) => log?.warn({ err, period: p }, 'leaders: settle failed'))))

  return {
    settle,

    /** Checks every hour whether a week or month has ended and pays its prizes. */
    start() {
      const first = setTimeout(settleAll, 20_000)
      const timer = setInterval(settleAll, SETTLE_EVERY)
      first.unref?.()
      timer.unref?.()
      return () => {
        clearTimeout(first)
        clearInterval(timer)
      }
    },

    /** The board of a period for the page; `me` is the signed-in user's own line (or null). */
    async get(period, user, now = new Date()) {
      const { from, to } = periodRange(period, now)
      const key = from ? `${period}:${from.toISOString()}` : 'all'
      const prev = previousRange(period, now)
      const [rows, all, before, s, paid] = await Promise.all([
        board(key, from, to),
        period === 'all' ? null : board('all', null, null),
        prev ? board(`${period}:${prev.from.toISOString()}`, prev.from, prev.to) : null,
        period === 'all' ? null : prizeSettings(),
        prev ? paidFor(period, prev.from) : null,
      ])
      const levels = new Map((all ?? rows).map((r) => [r.id, r.points]))
      const meId = user && !user.isGuest ? user.id : null
      // this period's prizes, as they stand now: the first three who have an AI work
      const prizes = s?.enabled ? s[period] : null
      const prizeOf = new Map(prizes ? eligible(rows).slice(0, 3).map((r, i) => [r.id, prizes[i]]) : [])
      const mine = meId ? rows.find((r) => r.id === meId) : null
      const ahead = mine && mine.rank > 1 ? rows[mine.rank - 2] : null
      return {
        period,
        startsAt: from?.toISOString() ?? null,
        endsAt: to?.toISOString() ?? null,
        players: rows.length,
        points: POINTS,
        workDayCap: WORK_DAY_CAP,
        toolDayCap: TOOL_DAY_CAP,
        streakDays: STREAK_DAYS,
        prizes,
        top: rows.slice(0, TOP).map((r) => pub(r, levels, meId, prizeOf.get(r.id) || null)),
        me: meId
          ? mine
            ? { ...pub(mine, levels, meId, prizeOf.get(mine.id) || null), toNext: ahead ? ahead.points - mine.points + 1 : 0 }
            : { rank: null, points: 0, ai: 0, works: 0, friends: 0, level: levelOf(levels.get(meId) ?? 0), me: true, toNext: null, prize: null, parts: null, activeDays: 0, streakNow: 0 }
          : null,
        winners: before ? eligible(before).slice(0, 3).map((r) => pub(r, levels, meId, paid?.get(r.id) ?? null)) : [],
      }
    },
  }
}
