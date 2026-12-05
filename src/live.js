// Live events from the server (GET /notifications/stream): while a signed-in tab is open, a new
// notification or a checked payment arrives at once — the balance, the bell and the payment list
// update and a notice with a sound appears, with no reload. Reconnects by itself (backoff), and
// after a gap re-reads the count and the balance so nothing missed stays stale.
import { api, currentUser, onUser, openEvents, updateUser } from './api.js'
import { refreshUnread } from './notifications.js'

const subs = new Set()
let ctrl = null
let userId = null
let timer = null
let wasConnected = false

/** `fn(event)` for every live event ({ type: 'notification' | 'payment', … }); returns the unsubscribe. */
export function onLive(fn) {
  subs.add(fn)
  return () => subs.delete(fn)
}

const emit = (ev) => subs.forEach((fn) => fn(ev))

/** The account's balance / premium after coins changed (the notice carries the balance, /me the rest). */
async function refreshMe(balance) {
  if (typeof balance === 'number') updateUser({ coins: balance })
  try {
    const me = await api.get('/me')
    if (me?.id === currentUser()?.id) updateUser(me)
  } catch {
    /* offline: the balance from the notice is enough for now */
  }
}

function handle(ev) {
  if (ev.type === 'hello') {
    // back after a gap (sleep, network): what happened meanwhile is read once
    if (wasConnected) {
      refreshUnread()
      refreshMe()
    }
    wasConnected = true
    return
  }
  if (ev.type === 'notification') {
    refreshUnread()
    const d = ev.notification?.data ?? {}
    if (typeof d.balance === 'number' || ev.notification?.kind === 'payment.cancelled') refreshMe(d.balance)
  }
  emit(ev)
}

function stop() {
  clearTimeout(timer)
  timer = null
  ctrl?.abort()
  ctrl = null
}

function connect(attempt = 0) {
  stop()
  if (!userId) return
  const mine = new AbortController()
  ctrl = mine
  const started = Date.now()
  openEvents('/notifications/stream', { onEvent: handle, signal: mine.signal })
    .catch((err) => err)
    .then((err) => {
      if (ctrl !== mine || mine.signal.aborted) return
      // a stream that lived a while (the server's 25-minute turn) reconnects at once
      const lived = Date.now() - started > 60_000
      const next = lived && !(err instanceof Error) ? 0 : attempt + 1
      const wait = next === 0 ? 300 : Math.min(60_000, 1000 * 2 ** Math.min(next, 6)) * (0.75 + Math.random() / 2)
      timer = setTimeout(() => connect(next), wait)
    })
}

/** Starts following the signed-in account (call once at startup). */
export function startLive() {
  const follow = (u) => {
    const id = u && !u.isGuest ? u.id : null
    if (id === userId) return
    userId = id
    wasConnected = false
    if (id) connect()
    else stop()
  }
  follow(currentUser())
  onUser(follow)
  // a phone that woke up: reconnect right away instead of waiting for the backoff
  const wake = () => {
    if (document.visibilityState === 'visible' && userId && timer) connect()
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', () => userId && connect())
}
