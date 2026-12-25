// A pause for an outside service that said "not now": Openverse answers anonymous callers 429
// after a few dozen searches, and Serper answers an account without credits 400. Asking again on
// every slide of every deck only made decks slower (each call waits for its answer) and filled the
// log (~1000 warnings in 3 days, 2026-12-25). While a service is paused it is skipped, and one
// warning says so.

/** @returns {{ paused(): boolean, pause(ms: number, why: string, log?: object): void }} */
export function createCooldown(name, defaultLog = null) {
  let until = 0
  return {
    paused: () => Date.now() < until,
    pause(ms, why, log = defaultLog) {
      const wasPaused = Date.now() < until
      until = Math.max(until, Date.now() + ms)
      if (!wasPaused) log?.warn?.({ via: name, why, minutes: Math.round(ms / 60000) }, 'image source paused')
    },
  }
}

/** How long to pause after an answer: Retry-After when the service gives one, else `fallbackMs`. */
export function retryAfterMs(res, fallbackMs) {
  const v = res?.headers?.get?.('retry-after')
  const s = Number(v)
  if (Number.isFinite(s) && s > 0) return Math.min(s * 1000, 6 * 3600_000)
  const at = v ? Date.parse(v) : NaN
  if (Number.isFinite(at) && at > Date.now()) return Math.min(at - Date.now(), 6 * 3600_000)
  return fallbackMs
}
