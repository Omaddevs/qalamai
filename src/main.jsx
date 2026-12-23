// first: older phones' browsers lack a few functions the app's modules call while loading
import './polyfills.js'
import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import OfflineScreen from './components/OfflineScreen.jsx'
import AppErrorBoundary, { isChunkError, reloadForNewVersion, watchNewVersion } from './components/AppErrorBoundary.jsx'
import { ready, useLang } from './i18n/index.js'
import './styles.css'
import './components/pro-badge.css' // after page CSS, so badge placements win
import './theme.css' // dark mode values
import { startSync } from './sync.js'
import { startTracking } from './track.js'
import { captureReferral } from './promos.js'
import { capturePromoLink } from './promoCodes.js'
import { startTelegramApp } from './tgapp.js'
import { startLive } from './live.js'
import { startPush } from './push.js'
import LiveNotices from './components/LiveNotices.jsx'
import SavedToast from './components/SavedToast.jsx'
import PushPrompt from './components/PushPrompt.jsx'

// index.html's watchdog reports how far start-up got when a page never opens
window.__qalamStage = 'main'

// a missing stylesheet of a page is fetched again; a tab opened before a deploy reloads when it must
watchNewVersion()

// iOS Safari ignores user-scalable=no for pinches; its own gesture events are the only way to stop
// the whole app zooming (the editor's own pinch runs on pointer events and is not affected)
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })

// /admin is a separate app: no guest session, no sync, no tracking.
const isAdmin = window.location.pathname.replace(/\/+$/, '') === '/admin'

if (!isAdmin) {
  // opened through a friend's invite link (?ref=CODE): remember it for sign-up
  captureReferral()
  // a partner's link (?promo=CODE): the code waits in this browser until the account uses it
  capturePromoLink()
  // localStorage ⇄ server, in the background (designs, documents, profile)
  startSync()
  startTracking()
  // checked payments and new notices arrive while the tab is open (no reload)
  startLive()
  // notices with the phone's own sound and vibration, even when the site is closed (Web Push)
  startPush()
}

// Changing the language remounts the app so every text — including module data — is read again.
function Root() {
  const lang = useLang()
  useEffect(booted, [])
  return (
    <>
      <AppErrorBoundary key={lang}>
        <App />
      </AppErrorBoundary>
      <LiveNotices />
      <SavedToast />
      <PushPrompt />
      <OfflineScreen />
    </>
  )
}

/** The app has drawn itself: index.html's boot watchdog stands down. */
function booted() {
  window.__qalamBooted = true
}

/** Waits at most `ms` for `p` (a hanging request must not keep the page white). */
const atMost = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))])

/** The language's texts — tried three times on a bad network before giving up. */
async function textsReady() {
  for (let i = 0; ; i++) {
    try {
      return await ready()
    } catch (err) {
      if (isChunkError(err) && reloadForNewVersion()) return new Promise(() => {})
      if (i >= 2) throw err
      await new Promise((r) => setTimeout(r, 1200 * (i + 1)))
    }
  }
}

// Only the shown language's texts are downloaded; render once they are in.
if (isAdmin) {
  import('./admin/AdminApp.jsx').catch((e) => (reloadForNewVersion(), Promise.reject(e))).then(({ default: AdminApp }) => {
    booted()
    return ReactDOM.createRoot(document.getElementById('root')).render(
      <React.StrictMode>
        <AppErrorBoundary
          texts={{
            'eb.newTitle': 'Yangi versiya çiqdi',
            'eb.newText': 'Davom etiş uçun sahifani yangilang.',
            'eb.title': 'Nimadir xato ketdi',
            'eb.text': 'Bu ekranda xatolik yuz berdi. Sahifani yangilang.',
            'eb.retry': 'Qayta urinib köriş',
            'eb.reload': 'Yangilaş',
          }}
        >
          <AdminApp />
        </AppErrorBoundary>
      </React.StrictMode>,
    )
  })
} else {
  window.__qalamStage = 'texts'
  Promise.all([textsReady(), atMost(startTelegramApp().catch(() => false), 15_000, false)]).then(() => {
    window.__qalamStage = 'render'
    ReactDOM.createRoot(document.getElementById('root')).render(
      <React.StrictMode>
        <Root />
      </React.StrictMode>,
    )
  })
}
