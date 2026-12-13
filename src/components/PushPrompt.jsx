// "Allow notifications?" — a plain Yes / Not now card shortly after the site opens, for anyone whose
// browser can get Web Push and hasn't been asked yet (people don't find the browser's settings on their own).
// The permission is requested only from the Yes tap (iPhone allows nothing else); a guest's subscription is
// made when they sign in. "Not now" hides it for three days. Not shown where Apple needs the Home Screen
// first, nor inside the Telegram Mini App.
import { useEffect, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { enablePush, onPush, pushState } from '../push.js'
import { t } from '../i18n/index.js'
import './push-prompt.css'

const KEY = 'qalam.pushAsk'
const LATER_MS = 3 * 24 * 3600_000
const AFTER_MS = 5_000 // let the page settle first

const snoozed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(KEY) || 0) < LATER_MS
  } catch {
    return false
  }
}

export default function PushPrompt() {
  const [state, setState] = useState(pushState)
  const [ready, setReady] = useState(false)
  const [hidden, setHidden] = useState(snoozed)
  const [busy, setBusy] = useState(false)

  useEffect(() => onPush(setState), [])
  useEffect(() => {
    const id = setTimeout(() => (setReady(true), setState(pushState())), AFTER_MS)
    return () => clearTimeout(id)
  }, [])

  const askable = state === 'off' && typeof Notification !== 'undefined' && Notification.permission === 'default'
  if (!ready || hidden || !askable || window.Telegram?.WebApp?.initData) return null
  if (location.pathname.replace(/\/+$/, '') === '/admin') return null

  const later = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()))
    } catch {
      /* shown again next time */
    }
    setHidden(true)
  }
  const turnOn = async () => {
    setBusy(true)
    const s = await enablePush()
    setBusy(false)
    if (s === 'on' || Notification.permission === 'granted') setHidden(true)
    else later()
  }

  return (
    <div className="psp" role="dialog" aria-label={t('push.ask')}>
      <span className="psp-ic" aria-hidden="true">
        <BellRing size={20} />
      </span>
      <div className="psp-txt">
        <b>{t('push.ask')}</b>
        <p>{t('push.body')}</p>
        <div className="psp-acts">
          <button type="button" className="psp-on" onClick={turnOn} disabled={busy}>
            {busy ? '…' : t('push.yes')}
          </button>
          <button type="button" className="psp-later" onClick={later}>
            {t('push.notnow')}
          </button>
        </div>
      </div>
      <button type="button" className="psp-x" onClick={later} aria-label={t('lv.close')}>
        <X size={16} />
      </button>
    </div>
  )
}
