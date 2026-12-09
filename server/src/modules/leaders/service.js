// «Reyting» (leaderboard): who made the most on QalamAI this week, this month, all time.
// Points come only from what the database already records, so nobody can type a score in:
//   AI iş     a coin spend on an AI action that was not refunded          POINTS.ai
//   iş        a design / document made (creations), at most WORK_DAY_CAP a day count
//   döst      a friend who signed up through the user's link and was rewarded
// Guests and blocked accounts are left out. Names are shortened ("Aziz K.") and ids never leave
// the server. A board is computed once per period and kept for TTL, so the page costs few queries.
import { sql } from 'drizzle-orm'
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

export function createLeaders(db) {
  const cache = new Map()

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

  const pub = (r, levels, meId) => ({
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
  })

  return {
    /** The board of a period for the page; `me` is the signed-in user's own line (or null). */
    async get(period, user, now = new Date()) {
      const { from, to } = periodRange(period, now)
      const key = from ? `${period}:${from.toISOString()}` : 'all'
      const prev = previousRange(period, now)
      const [rows, all, before] = await Promise.all([
        board(key, from, to),
        period === 'all' ? null : board('all', null, null),
        prev ? board(`${period}:${prev.from.toISOString()}`, prev.from, prev.to) : null,
      ])
      const levels = new Map((all ?? rows).map((r) => [r.id, r.points]))
      const meId = user && !user.isGuest ? user.id : null
      const mine = meId ? rows.find((r) => r.id === meId) : null
      const ahead = mine && mine.rank > 1 ? rows[mine.rank - 2] : null
      return {
        period,
        startsAt: from?.toISOString() ?? null,
        endsAt: to?.toISOString() ?? null,
        players: rows.length,
        points: POINTS,
        workDayCap: WORK_DAY_CAP,
        top: rows.slice(0, TOP).map((r) => pub(r, levels, meId)),
        me: meId
          ? mine
            ? { ...pub(mine, levels, meId), toNext: ahead ? ahead.points - mine.points + 1 : 0 }
            : { rank: null, points: 0, ai: 0, works: 0, friends: 0, level: levelOf(levels.get(meId) ?? 0), me: true, toNext: null }
          : null,
        winners: before ? before.slice(0, 3).map((r) => pub(r, levels, meId)) : [],
      }
    },
  }
}
