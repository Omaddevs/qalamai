// React.lazy that survives a bad network. A page's code chunk can fail to arrive (a dropped mobile
// connection, an in-app browser that gives up, a tab opened before a deploy). Plain React.lazy then
// either throws "Failed to fetch dynamically imported module" or — when something resolved the import
// with nothing — "Cannot read properties of undefined (reading 'default')", and the visitor is left
// with an error card or a white page. Here the import is tried again a few times; Chrome remembers a
// failed module address, so the later tries ask for the same file under a fresh query (?r=N). Only
// when every try fails does the page reload itself once (to the newest build), and failing that the
// error goes to AppErrorBoundary, which shows its card with a Reload button.
import { lazy as reactLazy } from 'react'
import { isChunkError, reloadForNewVersion } from '../components/AppErrorBoundary.jsx'

const WAITS = [700, 1600, 3200]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** The chunk address a failed import names ("…imported module: https://…/assets/x.js"), if any. */
const urlOf = (err) => String(err?.message ?? '').match(/https?:\/\/\S+?\.js\b/)?.[0] ?? null

/** `factory()` with retries; resolves to the module (never to undefined). */
export async function importWithRetry(factory, pick) {
  let lastErr = null
  for (let i = 0; i <= WAITS.length; i++) {
    try {
      let mod
      const url = i > 0 ? urlOf(lastErr) : null
      // the failed address again, but as a new module (a failed one is remembered by the browser)
      if (url) mod = await import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}r=${i}`)
      else mod = await factory()
      if (pick) mod = mod && { default: pick(mod) }
      if (mod && mod.default !== undefined) return mod
      lastErr = new Error('Importing a module script failed. (empty module)')
    } catch (err) {
      lastErr = err
      // a real bug in the page's code (not a download problem) is not retried
      if (!isChunkError(err) && !/fetch|network|load|import/i.test(String(err?.message ?? err))) throw err
    }
    if (i < WAITS.length) await sleep(WAITS[i])
  }
  // still nothing: reload once to the current build; the page stays on its loader meanwhile
  if (reloadForNewVersion()) return new Promise(() => {})
  throw lastErr
}

/** Drop-in for React.lazy. `pick(module)` chooses a named export (default: the default export). */
export function lazy(factory, pick) {
  return reactLazy(() => importWithRetry(factory, pick))
}
