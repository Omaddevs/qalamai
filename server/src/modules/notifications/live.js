// Live events for open tabs (Server-Sent Events): a new notification, a payment that was approved
// or rejected — the page updates the balance, the bell and plays a sound without a reload.
// One process keeps the open streams in memory; each tab holds one, closed after MAX_AGE_MS so the
// browser comes back with a fresh access token (a signed-out account stops receiving).
const PING_MS = 20_000
const MAX_AGE_MS = 25 * 60_000
const PER_USER = 8

export function createLiveHub({ log } = {}) {
  /** userId → Set<{ write, close }> */
  const byUser = new Map()

  function drop(userId, conn) {
    const set = byUser.get(userId)
    if (!set) return
    set.delete(conn)
    if (!set.size) byUser.delete(userId)
  }

  return {
    /**
     * Turns a hijacked reply into an event stream for `userId`. Resolves when the stream ends.
     * @param {import('node:http').ServerResponse} res
     */
    attach(userId, req, res) {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        // no-transform: Caddy must not compress a stream that stays open for 25 minutes — every open
        // tab held a zstd compressor (megabytes) and Caddy was killed when its memory ran out
        'cache-control': 'no-store, no-transform',
        connection: 'keep-alive',
        // nginx must pass every event on at once instead of buffering the response
        'x-accel-buffering': 'no',
      })
      res.flushHeaders?.()
      let closed = false
      const conn = {
        write(event) {
          if (closed) return
          res.write(`data: ${JSON.stringify(event)}\n\n`)
        },
        close() {
          if (closed) return
          closed = true
          clearInterval(ping)
          clearTimeout(age)
          drop(userId, conn)
          res.end()
        },
      }
      const set = byUser.get(userId) ?? new Set()
      // a user with many tabs: the oldest stream gives way
      if (set.size >= PER_USER) [...set][0].close()
      set.add(conn)
      byUser.set(userId, set)

      // a ping every 20 s keeps proxies from closing an idle connection, and lets the browser notice a
      // stream that died silently (a phone that slept) and open a new one
      const ping = setInterval(() => conn.write({ type: 'ping' }), PING_MS)
      const age = setTimeout(() => conn.close(), MAX_AGE_MS)
      ping.unref?.()
      age.unref?.()
      conn.write({ type: 'hello' })
      return new Promise((resolve) => {
        const done = () => {
          conn.close()
          resolve()
        }
        req.raw.on('close', done)
        res.on('error', done)
      })
    },

    /** Sends `event` to every open tab of `userId`. */
    publish(userId, event) {
      const set = byUser.get(userId)
      if (!set) return 0
      for (const conn of set) {
        try {
          conn.write(event)
        } catch (err) {
          log?.warn({ err }, 'live: write failed')
          conn.close()
        }
      }
      return set.size
    },

    /** Sends `event` to everyone connected (an announcement). */
    broadcast(event) {
      for (const userId of [...byUser.keys()]) this.publish(userId, event)
    },

    get size() {
      let n = 0
      for (const set of byUser.values()) n += set.size
      return n
    },

    closeAll() {
      for (const set of [...byUser.values()]) for (const conn of [...set]) conn.close()
    },
  }
}

/** What a tab needs to show one notification (the same shape the list API answers with). */
export const liveNotice = (row) => ({
  id: row.id,
  kind: row.kind,
  data: row.data ?? {},
  title: row.title ?? null,
  body: row.body ?? null,
  link: row.link ?? null,
  createdAt: row.createdAt,
})
