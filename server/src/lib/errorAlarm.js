// Every error, told to the bot's admins at once — so even a small one is fixed the same day.
//
// Where errors come from:
//  • the server: every log line at level "error" or "fatal" (pino's logMethod hook in app.js), which
//    takes in the unhandled 500s (lib/errors.js), failed jobs, failed AI calls, crashes (index.js);
//  • the browser: POST /api/v1/t/err (a screen fell to the error card, or an uncaught error/rejection).
//
// So the bot is never flooded: the same error (same text with numbers and ids taken out) is told
// once, then counted; one summary line "repeated N times" follows an hour later if it kept coming.
// At most MAX_PER_HOUR messages an hour; past that the rest are counted and told in one summary.
// A log line with `alarm: false` is not told (it is already told elsewhere, e.g. lib/aiKeyWatch.js).

export const REPEAT_MS = 3600_000
export const MAX_PER_HOUR = 20

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const cut = (s, n) => {
  const t = String(s ?? '')
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/** The error's text with what changes from one time to the next taken out, so repeats match. */
export function fingerprint(source, title, message) {
  const norm = (s) =>
    String(s ?? '')
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#')
      .replace(/\b[0-9a-z]*\d[0-9a-z]*\b/gi, '#')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200)
  return `${source}|${norm(title)}|${norm(message)}`
}

/** The first lines of a stack that are this project's code (not node_modules / node internals). */
export function shortStack(stack, lines = 4) {
  const frames = String(stack ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('at '))
  const own = frames.filter((l) => !/node_modules|node:internal|\(node:/.test(l))
  return (own.length ? own : frames)
    .slice(0, lines)
    .map((l) => l.replace(/(?:file:\/\/)?\/[^\s()]*?\/(src|assets)\//, '$1/'))
    .join('\n')
}

const HEADS = {
  server: '🔴 <b>Server xatosi</b>',
  fatal: '💥 <b>Server qulab tuşdi</b> (öziga qayta yonadi)',
  ui: '🟠 <b>Brauzer xatosi</b>',
}

/**
 * @param {{ notify?: ((text: string) => unknown) | null, now?: () => number, site?: string }} [o]
 */
export function createErrorAlarm({ notify = null, now = Date.now, site = 'QalamAI' } = {}) {
  /** fingerprint → { first, title, count (repeats since the last message), sentAt } */
  const seen = new Map()
  let hourStart = 0
  let sentThisHour = 0
  let dropped = 0
  let pending = Promise.resolve()

  const send = (text) => {
    if (!a.notify) return
    // one at a time, in order; a failure to send is swallowed here (the caller logs it as a warning,
    // never as an error, so telling can't loop)
    pending = pending.then(() => a.notify(text)).catch(() => {})
  }

  const budget = () => {
    const t = now()
    if (t - hourStart >= REPEAT_MS) {
      if (dropped) {
        const n = dropped
        dropped = 0
        hourStart = t
        sentThisHour = 1
        send(`⚠️ <b>${esc(site)}: yana ${n} ta xato xabari yuborilmadi</b> (soatiga ${MAX_PER_HOUR} tadan köp). Server loglariga qarang.`)
      } else {
        hourStart = t
        sentThisHour = 0
      }
    }
    if (sentThisHour >= MAX_PER_HOUR) {
      dropped++
      return false
    }
    sentThisHour++
    return true
  }

  const a = {
    notify,

    /**
     * One error. source: 'server' | 'fatal' | 'ui'.
     * @param {{ source?: string, title?: string, message?: string, stack?: string, where?: string, extra?: string }} e
     */
    report(e) {
      const source = HEADS[e.source] ? e.source : 'server'
      const title = cut(e.title || e.message || 'error', 300)
      const message = e.message && e.message !== e.title ? cut(e.message, 600) : ''
      const key = fingerprint(source, title, message)
      const t = now()
      const known = seen.get(key)
      if (known && t - known.sentAt < REPEAT_MS) {
        known.count++
        return
      }
      const repeats = known?.count ?? 0
      if (!budget()) return
      seen.set(key, { title, count: 0, sentAt: t })
      if (seen.size > 2000) seen.delete(seen.keys().next().value)
      const stack = shortStack(e.stack)
      const lines = [
        `${HEADS[source]} — ${esc(site)}`,
        '',
        `<b>${esc(title)}</b>`,
        message ? esc(message) : null,
        e.where ? `📍 ${esc(cut(e.where, 300))}` : null,
        e.extra ? esc(cut(e.extra, 300)) : null,
        stack ? `<pre>${esc(stack)}</pre>` : null,
        repeats ? `🔁 Oldingi xabardan beri yana ${repeats} marta takrorlandi.` : null,
        `🕒 ${new Date(t).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', hour12: false })}`,
      ]
      send(lines.filter((l) => l !== null).join('\n'))
    },

    /** Called every few minutes: "repeated N times" for errors that kept coming after their message. */
    tick() {
      const t = now()
      for (const [key, s] of seen) {
        if (t - s.sentAt < REPEAT_MS) continue
        if (s.count && budget()) {
          send(`🔁 <b>${esc(site)}</b>: «${esc(cut(s.title, 200))}» oxirgi soatda yana <b>${s.count}</b> marta takrorlandi.`)
          s.count = 0
          s.sentAt = t
        } else if (!s.count) seen.delete(key)
      }
      budget() // tells the dropped count once the hour is over
    },

    /** From a pino log call at level error/fatal: (obj?, msg?, ...) as pino takes them. */
    fromLog(args, level, bindings) {
      const [first, second] = args
      let obj = null
      let msg = ''
      if (first instanceof Error) {
        obj = { err: first }
        msg = typeof second === 'string' ? second : first.message
      } else if (first && typeof first === 'object') {
        obj = first
        msg = typeof second === 'string' ? second : ''
      } else msg = String(first ?? '')
      if (obj?.alarm === false) return
      const err = obj?.err instanceof Error ? obj.err : obj?.error instanceof Error ? obj.error : null
      const where = [obj?.method, obj?.url].filter(Boolean).join(' ')
      const extra = [
        obj?.userId ? `user ${obj.userId}` : null,
        obj?.jobId ? `job ${obj.jobId}` : null,
        obj?.tool ? `tool ${obj.tool}` : null,
        obj?.action ? `action ${obj.action}` : null,
        bindings?.reqId ? `req ${bindings.reqId}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
      a.report({
        source: level >= 60 ? 'fatal' : 'server',
        title: msg || err?.message || 'error',
        message: err ? `${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message}${err.code ? ` (${err.code})` : ''}` : '',
        stack: err?.stack,
        where,
        extra,
      })
    },

    /** Waits (at most ms) for the messages being sent — before the process exits. */
    flush(ms = 4000) {
      return Promise.race([pending, new Promise((r) => setTimeout(r, ms).unref?.())])
    },
  }
  return a
}

/** The one the server uses; app.js gives it the bot once the bot is made. */
export const errorAlarm = createErrorAlarm()
