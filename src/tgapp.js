// QalamAI as the Telegram bot's Mini App («Ilova», and the «✨ Ilovada yaratiş» buttons).
// The bot opens https://qalamai.uz/?tgapp=1&lang=…[&type=…&topic=…[&pages=…] | &open=coins|files|alifbo|tests] or /t/<code>?tgapp=1; Telegram adds
// #tgWebAppData=… to it. Telegram's script turns that into a signed `initData`, which the API
// exchanges for a session — so the app opens signed in, in the bot's language (?lang= is read by
// src/i18n), on the screen the bot asked for.
import { telegramWebAppSignIn } from './api.js'

const SCRIPT = 'https://telegram.org/js/telegram-web-app.js'

/** Opened from Telegram? (the query survives our own reloads; the hash is Telegram's) */
const fromTelegram = () => new URLSearchParams(window.location.search).has('tgapp') || /tgWebAppData=/.test(window.location.hash)

function loadScript() {
  if (window.Telegram?.WebApp) return Promise.resolve()
  return new Promise((resolve) => {
    const s = document.createElement('script')
    s.src = SCRIPT
    s.async = true
    s.onload = resolve
    s.onerror = resolve
    document.head.appendChild(s)
    setTimeout(resolve, 6000) // a blocked script must not hold the app
  })
}

/**
 * Runs before the first render. Resolves true when the page is the Mini App (signed in or not):
 * a failed sign-in falls back to the ordinary sign-in screen.
 */
export async function startTelegramApp() {
  if (!fromTelegram()) return false
  await loadScript()
  const wa = window.Telegram?.WebApp
  if (!wa?.initData) return false
  try {
    wa.ready()
    wa.expand()
    wa.disableVerticalSwipes?.() // the editor scrolls and drags; Telegram must not close the app on a swipe down
  } catch {
    /* an old Telegram client */
  }
  document.documentElement.classList.add('tg-app')

  const q = new URLSearchParams(window.location.search)
  try {
    await telegramWebAppSignIn(wa.initData, q.get('lang'))
  } catch {
    return true
  }

  // what the bot asked for — handed over the way the in-app shortcuts do it (HomePage reads these)
  const type = q.get('type')
  const topic = (q.get('topic') ?? '').slice(0, 300)
  if (type === 'Prezentatsiya') {
    sessionStorage.setItem('qalamai.tab', 'aideck')
    sessionStorage.setItem('qalamai.deckTopic', topic)
  } else if (type) {
    sessionStorage.setItem('qalamai.tab', 'home')
    // the pages chosen in the bot (its price was shown there) come preset
    const pages = Number(q.get('pages')) || null
    sessionStorage.setItem('qalamai.aiType', JSON.stringify({ type, topic, ...(pages ? { pages } : {}) }))
  } else if (q.get('open') === 'files' || q.get('open') === 'alifbo') {
    sessionStorage.setItem('qalamai.tab', q.get('open'))
  } else if (q.get('open') === 'tests') {
    // «Test yaratiş»: the teacher's composer, with the topic typed in the bot
    sessionStorage.setItem('qalamai.tab', 'tests')
    if (topic) sessionStorage.setItem('qalamai.qz.topic', topic)
  } else if (q.get('open') === 'coins') {
    import('./coins.js').then(({ openCoinShop }) => setTimeout(() => openCoinShop(), 900))
  }
  // straight into the app (not the landing page); ?lang stays so a reload keeps the language.
  // A student's test (/t/<code>, the bot's «Testni boşlaş») stays on its own page.
  const keep = new URLSearchParams({ tgapp: '1', ...(q.get('lang') ? { lang: q.get('lang') } : {}) })
  const test = /^\/t\/[a-z0-9]{6,12}\/?$/.test(window.location.pathname)
  window.history.replaceState(null, '', test ? `${window.location.pathname}?${keep}` : `/?${keep}#/`)
  return true
}
