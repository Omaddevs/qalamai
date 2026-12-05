import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import OfflineScreen from './components/OfflineScreen.jsx'
import AppErrorBoundary, { reloadForNewVersion, watchNewVersion } from './components/AppErrorBoundary.jsx'
import { ready, useLang } from './i18n/index.js'
import './styles.css'
import './components/pro-badge.css' // after page CSS, so badge placements win
import { startSync } from './sync.js'
import { startTracking } from './track.js'
import { captureReferral } from './promos.js'
import { capturePromoLink } from './promoCodes.js'
import { startTelegramApp } from './tgapp.js'
import { startLive } from './live.js'
import LiveNotices from './components/LiveNotices.jsx'

// a tab opened before a deploy reloads itself when it asks for a chunk that is gone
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
}

// Changing the language remounts the app so every text — including module data — is read again.
function Root() {
  const lang = useLang()
  return (
    <>
      <AppErrorBoundary key={lang}>
        <App />
      </AppErrorBoundary>
      <LiveNotices />
      <OfflineScreen />
    </>
  )
}

// Only the shown language's texts are downloaded; render once they are in.
if (isAdmin) {
  import('./admin/AdminApp.jsx').catch((e) => (reloadForNewVersion(), Promise.reject(e))).then(({ default: AdminApp }) =>
    ReactDOM.createRoot(document.getElementById('root')).render(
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
    ),
  )
} else Promise.all([ready(), startTelegramApp().catch(() => false)]).then(() =>
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>,
  ),
)
