// QalamAI service worker — only for notifications (Web Push). It never touches page requests, so it can't
// serve a stale site: no fetch handler, no caches.
//   push              → the phone's / computer's own notification, with its sound and vibration
//                       (skipped when a QalamAI tab is open and in front: that tab shows and speaks it)
//   notificationclick → brings an open QalamAI tab forward, or opens the site
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let n = {}
  try {
    n = event.data ? event.data.json() : {}
  } catch {
    n = { title: 'QalamAI', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const front = wins.find((w) => w.visibilityState === 'visible' && w.focused)
      // Safari drops a subscription whose pushes show nothing, so there every push is shown
      const sub = await self.registration.pushManager.getSubscription().catch(() => null)
      const apple = /push\.apple\.com/.test((sub && sub.endpoint) || '')
      if (front && !apple) return // the open tab has it already (live events), with its own card and voice
      await self.registration.showNotification(n.title || 'QalamAI', {
        body: n.body || '',
        icon: '/favicon-192.png',
        badge: '/favicon-96.png',
        tag: n.tag || n.id || 'qalam',
        renotify: true,
        silent: false,
        vibrate: [220, 90, 220, 90, 320],
        requireInteraction: /^payment\.|^coins\.purchase$|^support\.reply$/.test(n.kind || ''),
        timestamp: Date.now(),
        lang: 'uz',
        data: { url: n.url || '/#/', id: n.id || null },
      })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/#/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const mine = wins.find((w) => new URL(w.url).origin === self.location.origin)
      if (mine) {
        await mine.focus()
        mine.postMessage({ type: 'qalam:open-notifications', id: event.notification.data?.id ?? null })
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})

// the browser rotated the subscription: the open tabs subscribe again on their next start (src/push.js)
self.addEventListener('pushsubscriptionchange', () => {})
