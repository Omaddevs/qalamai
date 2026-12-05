// Notices that arrive while the tab is open (src/live.js): a card in the corner with a sound —
// «Tölovingiz tasdiqlandi! N coin tuşdi» with confetti colours, a rejection with its reason, any
// other new notification. When the tab is in the background and the browser allows it, a system
// notification shows too.
import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCircle2, Gift, X, XCircle } from 'lucide-react'
import { onLive } from '../live.js'
import { openCoinShop } from '../coins.js'
import { formatNumber, getLang, localeOf, t } from '../i18n/index.js'
import { api, postForBlob } from '../api.js'
import './live-notices.css'

const SHOW_MS = 9000
const n = (v) => formatNumber(Number(v) || 0, getLang())

/** { tone, title, body, action? } for one notification, or null to stay silent. */
function wordsOf(notice) {
  const d = notice.data ?? {}
  switch (notice.kind) {
    case 'coins.purchase':
      return d.payment
        ? {
            tone: 'ok',
            title: t('nt.payment.approved.title'),
            body: t('nt.payment.approved.body', { coins: n(d.coins), balance: n(d.balance) }),
            say: t('lv.say.approved', { coins: Number(d.coins) || 0 }),
            action: { label: t('nt.coins.action'), run: () => openCoinShop() },
          }
        : { tone: 'ok', title: t('nt.coins.purchase.title', { coins: n(d.coins) }), body: t('nt.coins.purchase.body', { balance: n(d.balance) }) }
    case 'coins.grant':
      return { tone: 'ok', title: t('nt.coins.grant.title', { coins: n(d.coins) }), body: t('nt.coins.grant.body', { balance: n(d.balance) }) }
    case 'payment.rejected':
      return {
        tone: 'bad',
        title: t('nt.payment.rejected.title'),
        body: t('nt.payment.rejected.body', { coins: n(d.coins), reason: d.reason ?? '' }),
        say: t('lv.say.rejected', { reason: d.reason ?? '' }),
        action: { label: t('nt.payment.rejected.action'), run: () => openCoinShop() },
      }
    case 'payment.cancelled':
      return { tone: 'bad', title: t('nt.payment.cancelled.title'), body: t(d.taken ? 'nt.payment.cancelled.body' : 'nt.payment.cancelled.bodyNone', { coins: n(d.coins), taken: n(d.taken), reason: d.reason ?? '' }) }
    case 'promo.friday':
      return { tone: 'gift', title: t('nt.promo.friday.title', { coins: n(d.coins) }), body: t('nt.promo.friday.body', { balance: n(d.balance) }) }
    case 'referral.reward':
      return { tone: 'gift', title: t('nt.referral.reward.title', { coins: n(d.coins) }), body: t(d.name ? 'nt.referral.reward.body' : 'nt.referral.reward.bodyNoName', { name: d.name ?? '', balance: n(d.balance) }) }
    case 'welcome':
    case 'referral.welcome':
      return null // shown on the sign-up screen itself
    case 'announce':
      return { tone: 'info', title: notice.title || t('lv.new'), body: notice.body ?? '' }
    default:
      return { tone: 'info', title: t('lv.new'), body: notice.body ?? d.reply ?? '' }
  }
}

/* ── voice: the notice is read aloud — QalamAI's own Uzbek voice (POST /voice/tts, cached on the
   server, no coins), the browser's voice for other languages or when the server can't answer ── */
const voiceEl = typeof Audio !== 'undefined' ? new Audio() : null
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='
let serverLangs = null
const voiceLangs = () => (serverLangs ??= api.get('/voice').then((r) => (r?.on ? r.langs : []), () => []))

function unlockVoice() {
  // iOS / Safari play sound later only on an element (and a speech engine) first used in a tap
  try {
    if (voiceEl && !voiceEl.dataset.unlocked && voiceEl.paused) {
      voiceEl.src = SILENCE
      voiceEl.play().then(() => (voiceEl.dataset.unlocked = '1'), () => {})
    }
    if (window.speechSynthesis && !unlockVoice.spoken) {
      unlockVoice.spoken = true
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      window.speechSynthesis.speak(u)
    }
  } catch {
    /* no audio here */
  }
}

function browserSay(text, lang) {
  try {
    if (!window.speechSynthesis) return
    const u = new SpeechSynthesisUtterance(text)
    u.lang = localeOf(lang)
    const v = window.speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase()))
    if (v) u.voice = v
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(u)
  } catch {
    /* no speech engine */
  }
}

async function say(text) {
  const clean = String(text ?? '').replace(/\p{Extended_Pictographic}/gu, '').trim().slice(0, 600)
  if (!clean) return
  const lang = getLang()
  try {
    if (voiceEl && (await voiceLangs()).includes(lang)) {
      const blob = await postForBlob('/voice/tts', { text: clean, lang })
      const url = URL.createObjectURL(blob)
      voiceEl.src = url
      voiceEl.onended = () => URL.revokeObjectURL(url)
      await voiceEl.play()
      return
    }
  } catch {
    /* the server voice or autoplay failed: the browser speaks instead */
  }
  browserSay(clean, lang)
}

/* ── sound: a short chime made on the spot (no file to download) ── */
let audio = null
function unlockAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
  } catch {
    audio = null
  }
}
function chime(tone) {
  try {
    unlockAudio()
    if (!audio) return
    const notes = tone === 'bad' ? [440, 349.2] : tone === 'info' ? [659.3, 880] : [523.3, 659.3, 784, 1046.5]
    const t0 = audio.currentTime + 0.02
    notes.forEach((f, i) => {
      const o = audio.createOscillator()
      const g = audio.createGain()
      o.type = 'sine'
      o.frequency.value = f
      const at = t0 + i * 0.11
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.18, at + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.45)
      o.connect(g).connect(audio.destination)
      o.start(at)
      o.stop(at + 0.5)
    })
  } catch {
    /* no sound on this device */
  }
}

function systemNotice(w) {
  try {
    if (document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return
    const sys = new Notification(w.title, { body: w.body, icon: '/favicon.svg', tag: 'qalam-live' })
    sys.onclick = () => {
      window.focus()
      sys.close()
    }
  } catch {
    /* some mobile browsers only allow notifications from a service worker */
  }
}

const ICON = { ok: CheckCircle2, bad: XCircle, gift: Gift, info: Bell }

export default function LiveNotices() {
  const [items, setItems] = useState([])
  const timers = useRef(new Map())

  useEffect(() => {
    // browsers allow sound only after the page was touched once
    const unlock = () => {
      unlockAudio()
      unlockVoice()
    }
    // every tap until it worked (cheap: each part stops trying once it is unlocked)
    window.addEventListener('pointerdown', unlock, { capture: true })
    window.addEventListener('keydown', unlock, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true })
      window.removeEventListener('keydown', unlock, { capture: true })
    }
  }, [])

  useEffect(() => {
    const all = timers.current
    const off = onLive((ev) => {
      if (ev.type !== 'notification' || !ev.notification) return
      const w = wordsOf(ev.notification)
      if (!w) return
      const id = ev.notification.id ?? String(Date.now())
      setItems((list) => [{ id, ...w }, ...list.filter((x) => x.id !== id)].slice(0, 3))
      chime(w.tone)
      // after the chime, the notice is read aloud (the payment result in words, others by their title)
      setTimeout(() => say(w.say ?? w.title), 650)
      systemNotice(w)
      clearTimeout(all.get(id))
      all.set(id, setTimeout(() => dismiss(id), w.tone === 'bad' ? SHOW_MS * 2 : SHOW_MS))
    })
    return () => {
      off()
      all.forEach(clearTimeout)
      all.clear()
    }
  }, [])

  const dismiss = (id) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setItems((list) => list.filter((x) => x.id !== id))
  }

  if (!items.length) return null
  return (
    <div className="lvn-stack" aria-live="polite">
      {items.map((it) => {
        const Icon = ICON[it.tone] ?? Bell
        return (
          <div key={it.id} className={`lvn lvn-${it.tone}`} role="status">
            {it.tone === 'ok' && (
              <span className="lvn-confetti" aria-hidden="true">
                {Array.from({ length: 10 }, (_, i) => (
                  <i key={i} style={{ '--i': i }} />
                ))}
              </span>
            )}
            <span className="lvn-ic">
              <Icon size={22} />
            </span>
            <div className="lvn-text">
              <b>{it.title}</b>
              {it.body && <p>{it.body}</p>}
              {it.action && (
                <button
                  type="button"
                  className="lvn-act"
                  onClick={() => {
                    dismiss(it.id)
                    it.action.run()
                  }}
                >
                  {it.action.label}
                </button>
              )}
            </div>
            <button type="button" className="lvn-x" aria-label={t('lv.close')} onClick={() => dismiss(it.id)}>
              <X size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
