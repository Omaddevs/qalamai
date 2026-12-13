// Web Push in the browser: notices reach the phone even when QalamAI is closed — the system's own sound
// and vibration — until the account signs out here (public/sw.js shows them).
//  • startPush(): registers the service worker; where notifications are already allowed, makes sure the
//    signed-in account's subscription is on the server (subscriptions rotate).
//  • enablePush(): asks for permission — only from a tap (iPhone allows nothing else) — and subscribes.
//  • stopPush(): on sign-out, the server forgets this browser and the browser forgets the subscription.
import { api, currentUser, onUser } from './api.js'
import { getLang } from './i18n/index.js'

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

/** 'on' · 'off' (can be asked) · 'denied' · 'ios-install' (iPhone: add to Home Screen first) · 'unsupported' */
export function pushState() {
  if (typeof window === 'undefined') return 'unsupported'
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (!supported) return isIOS() && !standalone() ? 'ios-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission === 'granted' && active) return 'on'
  return 'off'
}

let reg = null
let active = false
const subs = new Set()
const changed = () => subs.forEach((fn) => fn(pushState()))

/** `fn(state)` whenever pushState() changes; returns the unsubscribe. */
export function onPush(fn) {
  subs.add(fn)
  return () => subs.delete(fn)
}

/** True when this browser gets Web Push for the signed-in account (the page then shows no notice of its own). */
export const pushActive = () => active

const registered = () => {
  const u = currentUser()
  return Boolean(u && !u.isGuest)
}

async function registration() {
  if (reg) return reg
  if (!('serviceWorker' in navigator)) return null
  reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  return reg
}

const b64ToBytes = (s) => {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Subscribes this browser (permission must already be granted) and tells the server. */
async function subscribe() {
  const r = await registration()
  if (!r?.pushManager) return false
  await navigator.serviceWorker.ready
  let sub = await r.pushManager.getSubscription()
  const { key } = await api.get('/push/key')
  // a subscription made with another key (keys were replaced) can't receive our pushes
  if (sub && sub.options?.applicationServerKey) {
    const had = new Uint8Array(sub.options.applicationServerKey)
    const want = b64ToBytes(key)
    if (had.length !== want.length || had.some((b, i) => b !== want[i])) {
      await sub.unsubscribe().catch(() => {})
      sub = null
    }
  }
  sub ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) })
  const json = sub.toJSON()
  await api.post('/push/subscribe', { endpoint: json.endpoint, keys: json.keys, lang: getLang() })
  active = true
  changed()
  return true
}

/** Asks for permission (call from a tap) and subscribes. → the new pushState(). */
export async function enablePush() {
  const state = pushState()
  if (state === 'unsupported' || state === 'ios-install' || state === 'denied') return state
  try {
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    if (perm !== 'granted') {
      changed()
      return pushState()
    }
    // a guest only gives the permission now; the subscription is made when they sign in (startPush → sync)
    if (registered()) await subscribe()
  } catch (err) {
    console.warn('push subscribe failed', err)
  }
  changed()
  return pushState()
}

/** Sign-out: this browser stops getting the account's notices. */
export async function stopPush() {
  active = false
  try {
    const r = reg ?? (await navigator.serviceWorker?.getRegistration('/'))
    const sub = await r?.pushManager?.getSubscription()
    if (sub) {
      await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
      await sub.unsubscribe().catch(() => {})
    }
  } catch {
    /* nothing to undo */
  }
  changed()
}

/** Call once at startup (not in /admin). */
export function startPush() {
  if (!('serviceWorker' in navigator)) return
  // a notification tapped while a tab is open: show the notices
  navigator.serviceWorker.addEventListener?.('message', (e) => {
    if (e.data?.type === 'qalam:open-notifications') window.dispatchEvent(new Event('qalam:open-notifications'))
  })
  const sync = () => {
    if (!registered() || !('Notification' in window) || Notification.permission !== 'granted') return
    subscribe().catch((err) => console.warn('push sync failed', err))
  }
  let last = currentUser()?.id ?? null
  onUser((u) => {
    const id = u && !u.isGuest ? u.id : null
    if (id === last) return
    last = id
    if (id) sync()
    else active = false
  })
  // after the page has settled: the worker is tiny, but the first paint comes first
  setTimeout(() => {
    registration()
      .then(sync)
      .catch((err) => console.warn('service worker failed', err))
  }, 3000)
}
