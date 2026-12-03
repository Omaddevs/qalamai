// Saving a file the app made (a deck's PDF, a .docx, a logo …) — one place for every "Yuklab oliş" button.
//
// • An ordinary browser: a blob: link with `download`, clicked from the page. The link stays alive for a
//   minute: phones (iOS Safari, Android Chrome) start reading it later than desktops do, and a link
//   revoked after a second or two gave them an empty or failed download.
// • The Telegram Mini App: its web view ignores `download` and can't open blob: links at all, so the file
//   is parked on the server for a few minutes under a signed https link (POST /files/handoff) and Telegram
//   saves it itself — WebApp.downloadFile (Telegram 8.0+), or the link opens in the phone's browser.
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

/**
 * Save a Blob under `name`. Resolves once the download was handed over (or rejects when the
 * Telegram upload fails), so callers can say "downloaded" or "failed".
 */
export async function saveBlob(blob, name) {
  const wa = tgApp()
  if (wa) {
    const form = new FormData()
    form.append('file', blob, name)
    const { url } = await request('POST', '/files/handoff', { form })
    return tgDownload(wa, apiUrl(url), name)
  }
  const url = URL.createObjectURL(blob)
  clickLink(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Save a file that already has a URL: a signed server link (…&download=1) or a blob: URL of a file
 * kept on this device. Telegram gets server links as they are; a local blob is handed off first.
 */
export async function saveUrl(url, name) {
  const wa = tgApp()
  if (wa) {
    if (/^(blob|data):/.test(url)) return saveBlob(await (await fetch(url)).blob(), name)
    return tgDownload(wa, url, name)
  }
  clickLink(url, name)
}
