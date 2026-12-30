// Keeps the app from turning into a blank page.
//  • After a deploy the hashed files change: a tab opened before it asks for chunks that are gone
//    ("Failed to fetch dynamically imported module"). The page reloads itself once to the new version.
//  • Any other error while drawing shows a small card with "Reload" instead of an empty screen.
import { Component } from 'react'
import { has, t } from '../i18n/index.js'
import { reloadHeld } from '../lib/reloadGuard.js'
import './error-boundary.css'

const RELOAD_KEY = 'qalam.versionReload'
const CHUNK_ERROR = /does not provide an export named|dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch dynamically|Unable to preload CSS|ChunkLoadError|Loading chunk \d+ failed/i

export const isChunkError = (e) => CHUNK_ERROR.test(String(e?.message ?? e ?? ''))

/** Reload to the new version — once per 30 s, so a real outage never loops. Returns true when it reloads. */
export function reloadForNewVersion() {
  // the AI is writing a paid piece: never throw it away (the caller's own error handling takes over)
  if (reloadHeld()) return false
  let last = 0
  try {
    last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
  } catch {
    /* storage unavailable */
  }
  if (Date.now() - last < 30_000) return false
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    /* storage unavailable */
  }
  // the browser keeps /assets files for a year: ask the server for this page's scripts again first, so a
  // stale copy (a file name that once meant other contents) is replaced before the reload
  if (typeof window.__qalamFresh === 'function') window.__qalamFresh()
  else window.location.reload()
  return true
}

/** Listens for chunk load failures that happen outside React (preloads, background imports). */
export function watchNewVersion() {
  // Vite asks here before failing an import(). preventDefault() makes that import RESOLVE — with the
  // module when only a stylesheet was missing, but with `undefined` when the script itself failed,
  // which React.lazy turns into "Cannot read properties of undefined (reading 'default')". So: a
  // missing stylesheet is let through (and asked for once more), a missing script stays an error
  // for src/lib/lazy.js, which tries again and reloads only as the last resort.
  window.addEventListener('vite:preloadError', (e) => {
    const msg = String(e?.payload?.message ?? '')
    const css = msg.match(/Unable to preload CSS for (\S+)/)?.[1]
    if (!css) return
    e.preventDefault()
    setTimeout(() => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = `${css}${css.includes('?') ? '&' : '?'}r=1`
      document.head.appendChild(link)
    }, 1500)
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (isChunkError(e.reason)) reloadForNewVersion()
    else reportUiError(e.reason, '', 'rejection')
  })
  // any other uncaught error is told to the admins too, even when the screen keeps working
  window.addEventListener('error', (e) => {
    // a picture or script that failed to load fires here without an error object: not a code error
    if (!e?.error && !e?.message) return
    if (isChunkError(e.error ?? e.message)) return
    reportUiError(e.error ?? e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : '', 'error')
  })
}

const reported = new Set()

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

/**
 * Sends what broke to the server (POST /api/v1/t/err): it is logged and told to the bot's admins.
 * kind: 'card' (the screen fell to the error card), 'error' or 'rejection' (uncaught, screen still works).
 * The same message is sent once per page, at most 10 a page.
 */
export function reportUiError(error, components, kind = 'card') {
  try {
    const m = String(error?.message ?? error ?? '').slice(0, 500)
    if (!m || reported.has(m) || reported.size >= 10) return
    reported.add(m)
    const body = {
      k: kind,
      m,
      st: String(error?.stack ?? '').slice(0, 3000),
      cs: String(components ?? '').slice(0, 3000),
      p: `${location.pathname}${location.hash}`.slice(0, 300),
      b: document.querySelector('script[type=module][src]')?.getAttribute('src')?.slice(-40) ?? '',
    }
    fetch(`${API}/api/v1/t/err`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {})
  } catch {
    /* reporting must never break the card */
  }
}

const dict = (key, fallback) => (has(key) ? t(key) : fallback)

export default class AppErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    if (isChunkError(error) && reloadForNewVersion()) return
    console.error('UI error', error, info?.componentStack)
    reportUiError(error, info?.componentStack)
  }

  componentDidMount() {
    // moving elsewhere in the app gives the screen another chance
    this.onNav = () => this.state.error && this.setState({ error: null })
    window.addEventListener('hashchange', this.onNav)
    window.addEventListener('popstate', this.onNav)
  }

  componentWillUnmount() {
    window.removeEventListener('hashchange', this.onNav)
    window.removeEventListener('popstate', this.onNav)
  }

  render() {
    if (!this.state.error) return this.props.children
    const chunk = isChunkError(this.state.error)
    // the admin panel passes its own (Uzbek) texts: it doesn't load the app's dictionary
    const text = (key, fallback) => this.props.texts?.[key] ?? dict(key, fallback)
    return (
      <div className="eb" role="alert">
        <div className="eb-card">
          <span className="eb-ic" aria-hidden="true">
            {chunk ? '↻' : '!'}
          </span>
          <h2>{chunk ? text('eb.newTitle', 'A new version is out') : text('eb.title', 'Something went wrong')}</h2>
          <p>{chunk ? text('eb.newText', 'Reload the page to continue — your work is saved.') : text('eb.text', 'This screen hit an error. Reload the page — your work is saved.')}</p>
          <div className="eb-actions">
            {!chunk && (
              <button type="button" className="eb-btn soft" onClick={() => this.setState({ error: null })}>
                {text('eb.retry', 'Try again')}
              </button>
            )}
            <button type="button" className="eb-btn" onClick={() => window.location.reload()}>
              {text('eb.reload', 'Reload')}
            </button>
          </div>
        </div>
      </div>
    )
  }
}
