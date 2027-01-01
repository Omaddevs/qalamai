// Light / dark interface and the winter snow.
//
// The choice is kept in this browser: 'light', 'dark' or 'system' (follows the device). Dark mode is
// drawn by src/theme.css through the --dk-* variables that scripts/postcss-dark.mjs put into the app's
// stylesheets. It covers the app (home, tabs, file studio, sign-in); the editor and the public landing
// pages stay light, so slides and documents are always seen as they print.
import { useEffect, useState } from 'react'

const KEY = 'qalamai.theme'
const SNOW_KEY = 'qalamai.snow'
const listeners = new Set()
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null

let scope = false // is a page that has a dark look on screen
let pref = read(KEY, 'system')
let snowPref = read(SNOW_KEY, 'auto')

function read(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback
  } catch {
    return fallback
  }
}

function write(key, v) {
  try {
    localStorage.setItem(key, v)
  } catch {
    /* private mode */
  }
}

/** 'light' | 'dark': what the app looks like right now (the device decides for 'system'). */
export const resolvedTheme = () => (pref === 'system' ? (media?.matches ? 'dark' : 'light') : pref)

function apply() {
  const dark = scope && resolvedTheme() === 'dark'
  const html = document.documentElement
  if (dark) html.dataset.theme = 'dark'
  else delete html.dataset.theme
  html.style.colorScheme = dark ? 'dark' : ''
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0e0f11' : '#ffffff')
  listeners.forEach((fn) => fn())
}

media?.addEventListener?.('change', () => pref === 'system' && apply())

/** Pages with a dark look call this while they are on screen (App.jsx). */
export function setThemeScope(on) {
  if (scope === on) return
  scope = on
  apply()
}

export function setTheme(next) {
  pref = next
  write(KEY, next)
  // the colours change in one go, without every button animating its own transition
  const html = document.documentElement
  html.classList.add('theme-switching')
  apply()
  setTimeout(() => html.classList.remove('theme-switching'), 60)
}

/** Light ⇄ dark (from 'system' it goes to the opposite of what is shown). */
export const toggleTheme = () => setTheme(resolvedTheme() === 'dark' ? 'light' : 'dark')

/** The New Year season (1 December – 15 January): festive logo, splash and the snow switch. */
export function inSnowSeason(d = new Date()) {
  const m = d.getMonth()
  return m === 11 || (m === 0 && d.getDate() <= 15)
}

// Snow is off unless switched on (it made phones stutter); phones never get it, they have no switch
const phone = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches
export const snowOn = () => snowPref === 'on' && !phone()

export function setSnow(on) {
  snowPref = on ? 'on' : 'off'
  write(SNOW_KEY, snowPref)
  listeners.forEach((fn) => fn())
}

/** { theme: 'light'|'dark', pref, snow } — re-renders when any of them changes. */
export function useTheme() {
  const [, tick] = useState(0)
  useEffect(() => {
    const fn = () => tick((n) => n + 1)
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [])
  return { theme: resolvedTheme(), pref, snow: snowOn() }
}
