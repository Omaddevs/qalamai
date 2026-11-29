// Sends one thing to many chats within Telegram's limits (~30 messages a second for a bot; we keep
// to ~20). A 429 waits the time Telegram asks for and retries; 403 / "chat not found" means the
// person blocked the bot or deleted the account — they are marked so later broadcasts skip them.

const PER_SECOND = 20
const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref?.())

const isGone = (err) => err.status === 403 || (err.status === 400 && /chat not found|user is deactivated|PEER_ID_INVALID/i.test(err.message))

/**
 * @param {string[]} chatIds
 * @param {(chatId: string) => Promise<unknown>} sendOne
 * @param {{ onGone?: (chatId: string) => Promise<void>, onProgress?: (p: object) => void, signal?: AbortSignal, log?: object }} [o]
 * @returns {Promise<{ total: number, sent: number, gone: number, failed: number, stopped: boolean, ms: number }>}
 */
export async function broadcast(chatIds, sendOne, { onGone, onProgress, signal, log } = {}) {
  const started = Date.now()
  const p = { total: chatIds.length, done: 0, sent: 0, gone: 0, failed: 0, stopped: false }
  const gap = 1000 / PER_SECOND
  for (const chatId of chatIds) {
    if (signal?.aborted) {
      p.stopped = true
      break
    }
    const t0 = Date.now()
    for (let attempt = 0; ; attempt++) {
      try {
        await sendOne(chatId)
        p.sent++
        break
      } catch (err) {
        if (err.status === 429 && attempt < 3) {
          const wait = Number(err.retryAfter ?? /retry after (\d+)/i.exec(err.message)?.[1] ?? 5)
          await sleep((wait + 1) * 1000)
          continue
        }
        if (isGone(err)) {
          p.gone++
          await onGone?.(chatId).catch(() => {})
        } else {
          p.failed++
          log?.warn({ err, chatId }, 'bot broadcast: send failed')
        }
        break
      }
    }
    p.done++
    onProgress?.(p)
    const rest = gap - (Date.now() - t0)
    if (rest > 0) await sleep(rest)
  }
  return { total: p.total, sent: p.sent, gone: p.gone, failed: p.failed, stopped: p.stopped, ms: Date.now() - started }
}
