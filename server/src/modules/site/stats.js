// Public project numbers for the landing page's «Jonli statistika» carousel (GET /api/v1/site/stats).
// Everything is counted from the live database: visitors (page_views), registered accounts (users),
// what people made (creations, kept after deletion) and file-tool runs (jobs + usage, like the admin panel).
// The answer is cached in memory for a few seconds, so a busy landing page costs one set of queries.
import { sql } from 'drizzle-orm'

const rowsOf = (r) => r.rows ?? r
const num = (v) => Number(v ?? 0)
const DAY = 86_400_000
const TZ = 5 * 3_600_000 // Asia/Tashkent, no daylight saving
const LOCAL = (col) => sql.raw(`(${col} AT TIME ZONE 'UTC' + interval '5 hours')`)
const SPARK_DAYS = 14
const TTL = 20_000

/** Start of the local day `back` days ago, as a UTC instant. */
const localDayStart = (back) => new Date(Math.floor((Date.now() + TZ) / DAY) * DAY - TZ - back * DAY)
const dayKey = (d) => new Date(d.getTime() + TZ).toISOString().slice(0, 10)

/** 14 numbers, oldest first, from rows of { day: 'YYYY-MM-DD', n }. */
function series(rows) {
  const by = Object.fromEntries(rows.map((r) => [r.day, num(r.n)]))
  return Array.from({ length: SPARK_DAYS }, (_, i) => by[dayKey(localDayStart(SPARK_DAYS - 1 - i))] ?? 0)
}

export function createSiteStats(db) {
  let cached = null
  let pending = null

  async function compute() {
    const q = async (query) => rowsOf(await db.execute(query))
    const one = async (query) => (await q(query))[0] ?? {}
    const from = localDayStart(SPARK_DAYS - 1).toISOString()
    const today = localDayStart(0).toISOString()
    const fiveMin = new Date(Date.now() - 5 * 60_000).toISOString()

    const [visits, users, countries, kinds, jobs, device, visitDays, userDays] = await Promise.all([
      one(sql`SELECT count(DISTINCT visitor_id) AS total,
        count(DISTINCT visitor_id) FILTER (WHERE created_at >= ${fiveMin}) AS online,
        count(DISTINCT visitor_id) FILTER (WHERE created_at >= ${today}) AS today,
        count(DISTINCT country) FILTER (WHERE country IS NOT NULL AND country <> '??') AS countries FROM page_views`),
      one(sql`SELECT count(*) AS total, count(*) FILTER (WHERE registered_at >= ${today}) AS today
        FROM users WHERE NOT is_guest AND registered_at IS NOT NULL`),
      q(sql`SELECT country AS code, count(DISTINCT visitor_id) AS n FROM page_views
        WHERE country IS NOT NULL AND country <> '??' GROUP BY 1 ORDER BY 2 DESC LIMIT 5`),
      q(sql`SELECT kind, count(*) AS n FROM creations GROUP BY 1`),
      one(sql`SELECT count(*) AS n FROM jobs WHERE status = 'done'`),
      one(sql`SELECT coalesce(sum(count) FILTER (WHERE metric = 'local_runs'), 0) AS all_runs,
        coalesce(sum(count) FILTER (WHERE metric LIKE 'tool:%'), 0) AS known FROM usage
        WHERE metric LIKE 'tool:%' OR metric = 'local_runs'`),
      q(sql`SELECT to_char(${LOCAL('created_at')}, 'YYYY-MM-DD') AS day, count(DISTINCT visitor_id) AS n
        FROM page_views WHERE created_at >= ${from} GROUP BY 1`),
      q(sql`SELECT to_char(${LOCAL('registered_at')}, 'YYYY-MM-DD') AS day, count(*) AS n
        FROM users WHERE NOT is_guest AND registered_at >= ${from} GROUP BY 1`),
    ])

    const byKind = Object.fromEntries(kinds.map((r) => [r.kind, num(r.n)]))
    const made = Object.values(byKind).reduce((a, n) => a + n, 0)
    return {
      visitors: { total: num(visits.total), today: num(visits.today), online: num(visits.online), daily: series(visitDays) },
      users: { total: num(users.total), today: num(users.today), daily: series(userDays) },
      countryCount: num(visits.countries),
      countries: countries.map((r) => ({ code: String(r.code).toUpperCase(), n: num(r.n) })),
      made: {
        total: made,
        presentations: byKind.prezentatsiya ?? 0,
        coursework: byKind['kurs-ishi'] ?? 0,
        essays: byKind.referat ?? 0,
      },
      // browser runs: before tools were told apart only "local_runs" was counted, so take the larger
      tools: num(jobs.n) + Math.max(num(device.all_runs), num(device.known)),
      at: new Date().toISOString(),
    }
  }

  return {
    /** The numbers, at most TTL old; concurrent callers share one computation. */
    async get() {
      if (cached && Date.now() - cached.t < TTL) return cached.v
      pending ??= compute()
        .then((v) => ((cached = { t: Date.now(), v }), v))
        .finally(() => { pending = null })
      return pending
    },
  }
}
