// "Turn on notifications": a small card for a signed-in account whose browser can get Web Push but hasn't
// been asked yet — the permission is requested only from its button (iPhone allows nothing else). On an
// iPhone in Safari (not added to the Home Screen) it explains the one way Apple allows it. "Later" hides
// it for three days.
import { useEffect, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { currentUser, onUser } from '../api.js'
import { enablePush, onPush, pushState } from '../push.js'
import { t } from '../i18n/index.js'
import './push-prompt.css'

const KEY = 'qalam.pushAsk'
const LATER_MS = 3 * 24 * 3600_000
const AFTER_MS = 25_000 // let the person look around first

const snoozed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(KEY) || 0) < LATER_MS
  } catch {
    return false
  }
}

export default function PushPrompt() {
  const [state, setState] = useState(pushState)
  const [user, setUser] = useState(currentUser)
  const [ready, setReady] = useState(false)
  const [hidden, setHidden] = useState(snoozed)
  const [busy, setBusy] = useState(false)

  useEffect(() => onPush(setState), [])
  useEffect(() => onUser(setUser), [])
  useEffect(() => {
    const id = setTimeout(() => (setReady(true), setState(pushState())), AFTER_MS)
    return () => clearTimeout(id)
  }, [])

  const signedIn = user && !user.isGuest
  if (!ready || hidden || !signedIn || !(state === 'off' || state === 'ios-install')) return null
  if (location.pathname.replace(/\/+$/, '') === '/admin') return null

  const later = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()))
    } catch {
      /* shown again next time */
    }
    setHidden(true)
  }
  const ios = state === 'ios-install'
  const turnOn = async () => {
    setBusy(true)
    const s = await enablePush()
    setBusy(false)
    if (s !== 'on') later()
  }

  return (
    <div className="psp" role="dialog" aria-label={t('push.title')}>
      <span className="psp-ic" aria-hidden="true">
        <BellRing size={20} />
      </span>
      <div className="psp-txt">
        <b>{t('push.title')}</b>
        <p>{ios ? t('push.ios') : t('push.body')}</p>
        {!ios && (
          <div className="psp-acts">
            <button type="button" className="psp-on" onClick={turnOn} disabled={busy}>
              {busy ? '…' : t('push.on')}
            </button>
            <button type="button" className="psp-later" onClick={later}>
              {t('push.later')}
            </button>
          </div>
        )}
      </div>
      <button type="button" className="psp-x" onClick={later} aria-label={t('lv.close')}>
        <X size={16} />
      </button>
    </div>
  )
}
