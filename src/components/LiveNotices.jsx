// Notices that arrive while the tab is open (src/live.js): a card in the corner with a sound —
// «Tölovingiz tasdiqlandi! N coin tuşdi» with confetti colours, a rejection with its reason, any
// other new notification. When the tab is in the background and the browser allows it, a system
// notification shows too.
import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCircle2, Gift, X, XCircle } from 'lucide-react'
import { onLive } from '../live.js'
import { pushActive } from '../push.js'
import { openCoinShop } from '../coins.js'
import { openQalamChat } from './qalamChatBus.js'
import { formatNumber, getLang, t } from '../i18n/index.js'
import { api, postForBlob } from '../api.js'
import { speechParts, spokenUz } from '../../shared/spokenNotice.js'
import './live-notices.css'

const SHOW_MS = 9000
const n = (v) => formatNumber(Number(v) || 0, getLang())

/** { tone, title, body, action? } for one notification, or null to stay silent. */
function wordsOf(notice) {
  const d = notice.data ?? {}
  switch (notice.kind) {
    case 'coins.purchase':
      // approved for less than ordered: what arrived, what was asked, and the coins that sum bought
      if (d.payment && d.paid != null) {
        return {
          tone: 'ok',
          title: t('nt.payment.partial.title'),
          body: t('nt.payment.partial.body', { paid: n(d.paid), expected: n(d.expected), coins: n(d.coins), balance: n(d.balance) }),
          action: { label: t('nt.coins.action'), run: () => openCoinShop() },
        }
      }
      return d.payment
        ? {
            tone: 'ok',
            title: t('nt.payment.approved.title'),
            body: t('nt.payment.approved.body', { coins: n(d.coins), balance: n(d.balance) }),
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
        action: { label: t('nt.payment.rejected.action'), run: () => openCoinShop() },
      }
    case 'payment.cancelled':
      return { tone: 'bad', title: t('nt.payment.cancelled.title'), body: t(d.taken ? 'nt.payment.cancelled.body' : 'nt.payment.cancelled.bodyNone', { coins: n(d.coins), taken: n(d.taken), reason: d.reason ?? '' }) }
    case 'welcome.withheld':
      return { tone: 'info', title: t('nt.withheld.title'), body: t('nt.withheld.body', { coins: n(d.coins) }), action: { label: t('nt.coins.action'), run: () => openCoinShop() } }
    case 'promo.friday':
      return { tone: 'gift', title: t('nt.promo.friday.title', { coins: n(d.coins) }), body: t('nt.promo.friday.body', { balance: n(d.balance) }) }
    case 'leaders.prize':
      return { tone: 'gift', title: t('nt.leaders.prize.title', { coins: n(d.coins), place: d.place }), body: t('nt.leaders.prize.body', { balance: n(d.balance) }) }
    case 'referral.reward':
      return { tone: 'gift', title: t('nt.referral.reward.title', { coins: n(d.coins) }), body: t(d.name ? 'nt.referral.reward.body' : 'nt.referral.reward.bodyNoName', { name: d.name ?? '', balance: n(d.balance) }) }
    case 'donation.thanks':
      return { tone: 'gift', title: t('nt.donation.thanks.title'), body: t(d.public ? 'nt.donation.thanks.body' : 'nt.donation.thanks.bodyPrivate', { amount: n(d.amount) }) }
    case 'welcome':
    case 'referral.welcome':
      return null // shown on the sign-up screen itself
    case 'announce':
      return { tone: 'info', title: notice.title || t('lv.new'), body: notice.body ?? '' }
    case 'donation.reply':
      return { tone: 'gift', title: t('nt.donation.reply.title'), body: d.reply ?? '' }
    case 'support.reply':
      return { tone: 'info', title: t('nt.support.reply.title'), body: d.reply ?? '', action: { label: t('nt.support.reply.action'), run: openQalamChat } }
    default:
      return { tone: 'info', title: t('lv.new'), body: notice.body ?? d.reply ?? '' }
  }
}

/* ── voice: every notice is read aloud in Uzbek, by the man's voice of «AI taqdimotçi» (Sardor:
   POST /voice/tts with voice 'm', cached on the server, no coins). The server writes the text the way
   the voice reads it (current Latin spelling, numbers as words). Only Uzbek, whatever the interface
   language — and no foreign device voice standing in: without the server voice only the chime sounds. ── */
const voiceEl = typeof Audio !== 'undefined' ? new Audio() : null
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='
let uzVoice = null
const hasUzVoice = () => (uzVoice ??= api.get('/voice').then((r) => Boolean(r?.on && r.langs?.includes('uz') && r.genders?.uz?.includes('m')), () => false))


function unlockVoice() {
  // iOS / Safari play sound later only on an element first used in a tap
  try {
    if (voiceEl && !voiceEl.dataset.unlocked && voiceEl.paused) {
      voiceEl.src = SILENCE
      voiceEl.play().then(() => (voiceEl.dataset.unlocked = '1'), () => {})
    }
  } catch {
    /* no audio here */
  }
}

/** Lets the voice be heard with the iPhone's silent switch on (Safari 17+), only while it speaks. */
function audioSession(type) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type
  } catch {
    /* not supported */
  }
}

/** A louder, even voice: quiet phones and small speakers still carry it. */
let voiceOut = null
function voiceChain() {
  if (voiceOut?.context === audio) return voiceOut
  const comp = audio.createDynamicsCompressor()
  comp.threshold.value = -24
  comp.knee.value = 20
  comp.ratio.value = 6
  comp.attack.value = 0.003
  comp.release.value = 0.2
  const gain = audio.createGain()
  gain.gain.value = 1.8
  comp.connect(gain).connect(audio.destination)
  voiceOut = comp
  return comp
}

/** MP3 bytes → sound through the AudioContext the chime uses (unlocked by the first tap). */
function playThroughContext(bytes) {
  return new Promise((resolve, reject) => {
    unlockAudio()
    if (!audio) return reject(new Error('no audio context'))
    const done = (buffer) => {
      const src = audio.createBufferSource()
      src.buffer = buffer
      src.connect(voiceChain())
      src.onended = resolve
      src.start(audio.currentTime + 0.03)
    }
    // older Safari only knows the callback form of decodeAudioData
    const p = audio.decodeAudioData(bytes, done, reject)
    if (p?.then) p.catch(reject)
  })
}

/** The sound of one piece (from the server's voice cache, or made now). */
const fetchPiece = (text) => postForBlob('/voice/tts', { text, lang: 'uz', voice: 'm', rate: 1 })

/** Plays one MP3: through Web Audio, else the audio element. */
async function playBlob(blob) {
  try {
    // the context the chime already plays through: allowed wherever the chime was heard
    await playThroughContext(await blob.arrayBuffer())
    return
  } catch {
    /* no Web Audio: try the audio element */
  }
  if (!voiceEl) return
  const url = URL.createObjectURL(blob)
  try {
    voiceEl.src = url
    await new Promise((resolve, reject) => {
      voiceEl.onended = resolve
      voiceEl.onerror = reject
      voiceEl.play().catch(reject)
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

let speaking = Promise.resolve()

/**
 * Reads the words aloud right after the chime. All pieces are asked for at once and played in order as
 * they arrive — the first, short piece is usually cached, so the voice starts without a wait. Notices
 * that arrive together are read one after another, never on top of each other.
 */
function say(text, chimeAt = 0) {
  const parts = speechParts(text)
  if (!parts.length) return
  const job = async () => {
    if (!(await hasUzVoice())) return
    const sounds = parts.map((p) => fetchPiece(p).catch(() => null))
    const wait = chimeAt + 650 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    audioSession('playback')
    try {
      for (const sound of sounds) {
        const blob = await sound
        if (!blob) continue
        try {
          await playBlob(blob)
        } catch {
          return // autoplay refused: the chime has sounded already
        }
      }
    } finally {
      audioSession('auto')
    }
  }
  speaking = speaking.then(job, job)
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
      g.gain.exponentialRampToValueAtTime(0.32, at + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.45)
      o.connect(g).connect(audio.destination)
      o.start(at)
      o.stop(at + 0.5)
    })
  } catch {
    /* no sound on this device */
  }
}

/** Android phones buzz too (iPhones don't let pages vibrate). */
function buzz(tone) {
  try {
    navigator.vibrate?.(tone === 'bad' ? [300, 120, 300] : [180, 80, 180])
  } catch {
    /* not allowed before the first tap */
  }
}

function systemNotice(w, id) {
  try {
    // Web Push shows it already (public/sw.js), with the same tag
    if (pushActive()) return
    if (document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return
    const sys = new Notification(w.title, { body: w.body, icon: '/favicon-192.png', tag: id || 'qalam-live' })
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
      w.say = spokenUz(ev.notification)
      const id = ev.notification.id ?? String(Date.now())
      setItems((list) => [{ id, ...w }, ...list.filter((x) => x.id !== id)].slice(0, 3))
      chime(w.tone)
      buzz(w.tone)
      // the words are fetched at once and read aloud right after the chime
      say(w.say, Date.now())
      systemNotice(w, id)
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
