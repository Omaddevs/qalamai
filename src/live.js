// Live events from the server (GET /notifications/stream): while a signed-in tab is open, a new
// notification or a checked payment arrives at once — the balance, the bell and the payment list
// update and a spoken notice appears, with no reload.
// It must work everywhere, so three layers back each other up:
//   1. the event stream (pings every 20 s; silence for 50 s = a dead stream → a new one);
//   2. catch-up: on reconnect, on return to the tab and when the network is back, the latest notices
//      are read and any new unread one is shown as if it had just arrived;
//   3. polling every 12 s while the stream can't be opened (old webviews, strict proxies).
import { api, currentUser, onUser, openEvents, updateUser } from './api.js'
import { refreshUnread } from './notifications.js'

const STALE_MS = 50_000
const POLL_MS = 12_000

const subs = new Set()
let ctrl = null
let userId = null
let retryTimer = null
let pollTimer = null
let lastData = 0
let connected = false
let failures = 0
let openedAt = 0
/** Notice ids already shown (or there before this tab started) — never announced twice. */
let known = new Set()
let baselined = false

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
    if (me?.id && me.id === currentUser()?.id) updateUser(me)
  } catch {
    /* offline: the balance from the notice is enough for now */
  }
}

function announce(notice) {
  if (!notice?.id) return
  if (known.has(notice.id)) return
  known.add(notice.id)
  const d = notice.data ?? {}
  if (typeof d.balance === 'number' || /^(coins|payment|promo|referral)\./.test(notice.kind ?? '')) refreshMe(d.balance)
  refreshUnread()
  emit({ type: 'notification', notification: notice })
}

/** Reads the latest notices: the first time it only remembers them, later it shows the new unread ones. */
let catching = null
function catchUp() {
  if (!userId) return Promise.resolve()
  catching ??= (async () => {
    try {
      const res = await api.get('/notifications?limit=15')
      const items = res?.items ?? []
      if (!baselined) {
        baselined = true
        for (const n of items) known.add(n.id)
      } else {
        // oldest first, so several missed notices appear in the order they happened
        const fresh = items.filter((n) => !n.read && !known.has(n.id)).reverse()
        for (const n of fresh) announce(n)
        if (!fresh.length) refreshMe()
      }
    } catch {
      /* offline or signed out: next time */
    } finally {
      catching = null
    }
  })()
  return catching
}

function handle(ev) {
  lastData = Date.now()
  // a stream counts as healthy once it has stayed up a while (pings come every 20 s; see connect)
  if (connected && failures && lastData - openedAt > 15_000) failures = 0
  if (ev.type === 'ping') return
  if (ev.type === 'hello') {
    connected = true
    stopPolling()
    catchUp() // anything that happened while there was no stream
    return
  }
  if (ev.type === 'notification') return announce(ev.notification)
  emit(ev)
}

function startPolling() {
  if (pollTimer || !userId) return
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') catchUp()
  }, POLL_MS)
}
function stopPolling() {
  clearInterval(pollTimer)
  pollTimer = null
}

function stop() {
  clearTimeout(retryTimer)
  retryTimer = null
  ctrl?.abort()
  ctrl = null
  connected = false
}

function connect() {
  stop()
  if (!userId) return
  const mine = new AbortController()
  ctrl = mine
  lastData = Date.now()
  openedAt = Date.now()
  openEvents('/notifications/stream', { onEvent: handle, signal: mine.signal })
    .catch((err) => err)
    .then((err) => {
      if (ctrl !== mine || mine.signal.aborted) return
      const hadStream = connected
      connected = false
      // a stream some proxy closes right after it opened is a failure too: reconnecting at once would
      // loop many times a minute and the server's rate limit (429) would then refuse this account
      const brief = Date.now() - openedAt < 15_000
      if (!hadStream || err instanceof Error || brief) failures++
      // the stream can't be held here: keep the page fresh by polling meanwhile
      if (failures >= 2) startPolling()
      const wait = hadStream && !(err instanceof Error) && !brief ? 500 : Math.min(60_000, 1000 * 2 ** Math.min(failures, 6)) * (0.75 + Math.random() / 2)
      retryTimer = setTimeout(connect, wait)
    })
}

/** Starts following the signed-in account (call once at startup). */
export function startLive() {
  const follow = (u) => {
    const id = u && !u.isGuest ? u.id : null
    if (id === userId) return
    userId = id
    known = new Set()
    baselined = false
    failures = 0
    stopPolling()
    if (id) {
      catchUp() // remember what is already there, so only new notices are announced
      connect()
    } else stop()
  }
  follow(currentUser())
  onUser(follow)

  // a stream that went quiet (a sleeping phone, a dropped connection) is replaced
  setInterval(() => {
    if (userId && ctrl && Date.now() - lastData > STALE_MS) connect()
  }, 15_000)

  // back to the tab / back online: show what happened meanwhile at once and make sure the stream lives
  const wake = () => {
    if (!userId || document.visibilityState !== 'visible') return
    catchUp()
    if (!connected || Date.now() - lastData > STALE_MS) connect()
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)
  window.addEventListener('online', wake)
  window.addEventListener('pageshow', wake)
}
