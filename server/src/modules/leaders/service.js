// «Reyting» (leaderboard): who made the most on QalamAI this week, this month, all time.
// Points come only from what the database already records, so nobody can type a score in:
//   AI iş     a coin spend on an AI action that was not refunded          POINTS.ai
//   iş        a design / document made (creations), at most WORK_DAY_CAP a day count
//   döst      a friend who signed up through the user's link and was rewarded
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

export const POINTS = { ai: 10, work: 3, friend: 25 }
export const WORK_DAY_CAP = 10
export const PERIODS = ['week', 'month', 'all']
/** Levels by all-time points: the badge next to a name. */
export const LEVELS = [
  { id: 'legend', min: 3000 },
  { id: 'master', min: 1000 },
  { id: 'pro', min: 300 },
  { id: 'active', min: 50 },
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

export function createLeaders({ db, coins = null, notifier = null, promos = null, log = null }) {
  const cache = new Map()
  const prizeSettings = async () => (promos ? (await promos.settings()).leaders : null)

  /** Every user with points in [from, to), best first. */
  async function compute(from, to) {
    const inRange = (col) =>
      from ? sql`${sql.raw(col)} >= ${from.toISOString()} AND ${sql.raw(col)} < ${to.toISOString()}` : sql`TRUE`
    const rows = rowsOf(
      await db.execute(sql`
        WITH ai AS (
          SELECT s.user_id, count(*)::int AS n, max(s.created_at) AS last FROM coin_ledger s
          WHERE s.reason = 'spend' AND ${inRange('s.created_at')}
            AND NOT EXISTS (SELECT 1 FROM coin_ledger r WHERE r.user_id = s.user_id AND r.reason = 'refund' AND r.ref = 'refund:' || s.ref)
          GROUP BY 1
        ), works AS (
          SELECT user_id, sum(LEAST(n, ${WORK_DAY_CAP}))::int AS n, max(last) AS last FROM (
            SELECT user_id, ((created_at AT TIME ZONE 'UTC') + interval '5 hours')::date AS d, count(*) AS n, max(created_at) AS last
            FROM creations c WHERE ${inRange('c.created_at')} GROUP BY 1, 2
          ) x GROUP BY 1
        ), fr AS (
          SELECT referrer_id AS user_id, count(*)::int AS n, max(created_at) AS last FROM referrals f
          WHERE f.status = 'rewarded' AND ${inRange('f.created_at')} GROUP BY 1
        ), ids AS (SELECT user_id FROM ai UNION SELECT user_id FROM works UNION SELECT user_id FROM fr)
        SELECT u.id, u.name, u.avatar_key, u.avatar_at,
          coalesce(ai.n, 0) AS ai, coalesce(works.n, 0) AS works, coalesce(fr.n, 0) AS friends,
          greatest(ai.last, works.last, fr.last) AS last
        FROM ids JOIN users u ON u.id = ids.user_id
        LEFT JOIN ai ON ai.user_id = u.id LEFT JOIN works ON works.user_id = u.id LEFT JOIN fr ON fr.user_id = u.id
        WHERE NOT u.is_guest AND u.blocked_at IS NULL
      `),
    )
    return rows
      .map((r) => {
        const ai = Number(r.ai)
        const works = Number(r.works)
        const friends = Number(r.friends)
        return {
          id: r.id,
          name: shortName(r.name),
          avatarUrl: avatarUrlOf(r.id, r.avatar_key, r.avatar_at),
          ai,
          works,
          friends,
          points: ai * POINTS.ai + works * POINTS.work + friends * POINTS.friend,
          lastAt: r.last ? new Date(r.last).toISOString() : null,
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
        prizes,
        top: rows.slice(0, TOP).map((r) => pub(r, levels, meId, prizeOf.get(r.id) || null)),
        me: meId
          ? mine
            ? { ...pub(mine, levels, meId, prizeOf.get(mine.id) || null), toNext: ahead ? ahead.points - mine.points + 1 : 0 }
            : { rank: null, points: 0, ai: 0, works: 0, friends: 0, level: levelOf(levels.get(meId) ?? 0), me: true, toNext: null, prize: null }
          : null,
        winners: before ? eligible(before).slice(0, 3).map((r) => pub(r, levels, meId, paid?.get(r.id) ?? null)) : [],
      }
    },
  }
}
