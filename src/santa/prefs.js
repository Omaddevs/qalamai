// The user's Qorbobo choices (Profil → Sozlamalar), kept in this browser:
//   flights: does he fly over the site at all (on entry and every hour)? on by default
//   music:   does his song play while he flies? on by default
// A gift still waits in the corner when flights are off.
import { useEffect, useState } from 'react'

const FLY_KEY = 'qalam.santa.fly'
export const MUTE_KEY = 'qalam.santa.mute'
const EVENT = 'qalam:santa-prefs'

const read = (k) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k, v) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT))
}

export const santaFlies = () => read(FLY_KEY) !== '0'
export const setSantaFlies = (on) => write(FLY_KEY, on ? '1' : '0')
export const santaMuted = () => read(MUTE_KEY) === '1'
export const setSantaMuted = (on) => write(MUTE_KEY, on ? '1' : '0')

/** { flies, muted }, re-read when either changes (in this tab or another). */
export function useSantaPrefs() {
  const [, tick] = useState(0)
  useEffect(() => {
    const fn = () => tick((n) => n + 1)
    window.addEventListener(EVENT, fn)
    window.addEventListener('storage', fn)
    return () => {
      window.removeEventListener(EVENT, fn)
      window.removeEventListener('storage', fn)
    }
  }, [])
  return { flies: santaFlies(), muted: santaMuted() }
}
