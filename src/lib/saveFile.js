// Saving a file the app made (a deck's PDF, a .docx, a logo …) — one place for every "Yuklab oliş" button.
//
// • A computer, an iPhone: a blob: link with `download`, clicked from the page. The link stays alive for a
//   minute: phones start reading it later than desktops do, and a link revoked after a second or two gave
//   them an empty or failed download. iPhone files land in Files → Downloads.
// • Android: the file is parked on the server for a few minutes under a signed https link
//   (POST /files/handoff) and the phone's own download manager fetches it — the one path every Android
//   browser (Chrome, Samsung, Xiaomi, Opera, Yandex …) handles: a "Downloaded" notification, the file in
//   the Download folder. Many of them fail or cancel blob: downloads. Offline or too big: blob as before.
// • An app's built-in browser (Instagram, Facebook, TikTok …) can't save files at all: the file is parked
//   the same way and the person gets a sheet to open it in the real browser or share it.
// • The Telegram Mini App: its web view ignores `download` and can't open blob: links at all, so the file
//   is parked the same way and Telegram saves it itself — WebApp.downloadFile (Telegram 8.0+), or the link
//   opens in the phone's browser.
// Every save tells the page (event "qalam:saved") so SavedToast can say where the file went.
import { apiUrl, request } from '../api.js'

const tgApp = () => {
  const wa = window.Telegram?.WebApp
  return wa?.initData ? wa : null
}

let tgQueue = Promise.resolve()

/**
 * Telegram saves the file at this https URL (or the phone's browser opens it). Telegram shows one
 * "Download file?" popup at a time — a second call while one is open fails — so downloads take turns;
 * each turn ends when the popup closes (or after a while, in case a client never says).
 */
function tgDownload(wa, url, name) {
  const abs = new URL(url, window.location.href).href
  const turn = tgQueue.then(
    () =>
      new Promise((resolve) => {
        if (typeof wa.downloadFile === 'function' && wa.isVersionAtLeast?.('8.0')) {
          const timer = setTimeout(resolve, 60_000)
          try {
            wa.downloadFile({ url: abs, file_name: name }, () => {
              clearTimeout(timer)
              resolve()
            })
            return
          } catch {
            clearTimeout(timer) // an old client that claims the version: open the link instead
          }
        }
        wa.openLink(abs)
        resolve()
      }),
  )
  tgQueue = turn
  return turn
}

function clickLink(href, name) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.rel = 'noopener'
  a.style.display = 'none'
  // Firefox and some mobile browsers ignore a click on a link that isn't in the document
  document.body.append(a)
  a.click()
  a.remove()
}

const UA = typeof navigator === 'undefined' ? '' : navigator.userAgent
export const isAndroid = /Android/i.test(UA)
export const isIOS = /iPhone|iPad|iPod/.test(UA) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
/** An app's own web view (Instagram, Facebook, TikTok, Snapchat, LINE, an Android WebView …): no downloads. */
export const inAppBrowser = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Line\/|Snapchat|TikTok|musical_ly|BytedanceWebview|Pinterest|; wv\)|Telegram-Android|TelegramBot/i.test(UA)

const HANDOFF_MAX = 190 * 1048576

/** Tells SavedToast (and anyone listening) what was saved and how. */
function saved(detail) {
  try {
    window.dispatchEvent(new CustomEvent('qalam:saved', { detail }))
  } catch {
    /* an old browser: no toast */
  }
}

/** The file parked on the server → its absolute https link (valid ~30 minutes). */
async function park(blob, name) {
  const form = new FormData()
  form.append('file', blob, name)
  const { url } = await request('POST', '/files/handoff', { form })
  return new URL(apiUrl(url), window.location.href).href
}

/**
 * Save a Blob under `name`. Resolves once the download was handed over (or rejects when the
 * Telegram upload fails), so callers can say "downloaded" or "failed".
 */
export async function saveBlob(blob, name) {
  const wa = tgApp()
  if (wa) {
    const url = await park(blob, name)
    return tgDownload(wa, url, name)
  }
  if ((isAndroid || inAppBrowser) && blob.size <= HANDOFF_MAX) {
    let link = null
    try {
      link = await park(blob, name)
    } catch {
      /* offline or not signed in: the blob way below */
    }
    if (link) {
      if (inAppBrowser) return saved({ name, blob, link, via: 'inapp' })
      clickLink(link, name)
      return saved({ name, blob, link, via: 'android' })
    }
  }
  const url = URL.createObjectURL(blob)
  clickLink(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  saved({ name, blob, via: isIOS ? 'ios' : isAndroid ? 'android-blob' : 'desktop' })
}

/**
 * Save a file that already has a URL: a signed server link (…&download=1) or a blob: URL of a file
 * kept on this device. Telegram gets server links as they are; a local blob is handed off first.
 */
export async function saveUrl(url, name) {
  const wa = tgApp()
  if (/^(blob|data):/.test(url)) {
    if (wa || isAndroid || inAppBrowser) return saveBlob(await (await fetch(url)).blob(), name)
  } else if (wa) return tgDownload(wa, url, name)
  const abs = /^(blob|data):/.test(url) ? url : new URL(url, window.location.href).href
  if (inAppBrowser && !/^(blob|data):/.test(url)) return saved({ name, link: abs, via: 'inapp' })
  clickLink(abs, name)
  saved({ name, link: /^(blob|data):/.test(url) ? null : abs, via: isIOS ? 'ios' : isAndroid ? 'android' : 'desktop' })
}
