// Notices that arrive while the tab is open (src/live.js): a card in the corner with a sound —
// «Tölovingiz tasdiqlandi! N coin tuşdi» with confetti colours, a rejection with its reason, any
// other new notification. When the tab is in the background and the browser allows it, a system
// notification shows too.
import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCircle2, Gift, X, XCircle } from 'lucide-react'
import { onLive } from '../live.js'
import { openCoinShop } from '../coins.js'
import { openQalamChat } from './qalamChatBus.js'
import { formatNumber, getLang, t } from '../i18n/index.js'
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
    case 'promo.friday':
      return { tone: 'gift', title: t('nt.promo.friday.title', { coins: n(d.coins) }), body: t('nt.promo.friday.body', { balance: n(d.balance) }) }
    case 'referral.reward':
      return { tone: 'gift', title: t('nt.referral.reward.title', { coins: n(d.coins) }), body: t(d.name ? 'nt.referral.reward.body' : 'nt.referral.reward.bodyNoName', { name: d.name ?? '', balance: n(d.balance) }) }
    case 'welcome':
    case 'referral.welcome':
      return null // shown on the sign-up screen itself
    case 'announce':
      return { tone: 'info', title: notice.title || t('lv.new'), body: notice.body ?? '' }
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

const count = (v) => Math.max(0, Math.round(Number(v) || 0))
const sentence = (s) => {
  const x = String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '')
  return x ? `${x}.` : ''
}

/** A message written by the team, cut at a sentence end so the voice never stops mid-word (the voice takes 900 characters). */
const clip = (text, max = 700) => {
  const x = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (x.length <= max) return sentence(x)
  const cut = x.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

/**
 * The Uzbek voice reads only Uzbek: Latin, or Uzbek Cyrillic. Russian (no ў қ ғ ҳ and no Uzbek endings, or ы щ) would come
 * out garbled, so such a message is announced without being read.
 */
const isUzbek = (text) => {
  const x = String(text ?? '')
  if (!/[\u0400-\u04FF]/.test(x)) return true
  if (/[ўқғҳ]/i.test(x)) return true
  // no Uzbek-only letter: Uzbek endings and words must be there, Russian-only letters must not
  return !/[ыщ]/i.test(x) && /(лар|лари|нинг|ни|га|да|дан|ган|миз|сиз|учун|ва|янги)(?=[\s.,!?:;)]|$)/i.test(x)
}

/** What the voice says for one notice — Uzbek only (new alphabet; the server converts it for the voice). */
export function spokenUz(notice) {
  const d = notice.data ?? {}
  const balance = typeof d.balance === 'number' ? ` Endi hisobingizda ${count(d.balance)} ta tanga bor.` : '' // i18n-ignore
  switch (notice.kind) {
    case 'coins.purchase':
      return d.payment
        ? `Tabriklaymiz! Tölovingiz tasdiqlandi. Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
        : `Xaridingiz uçun rahmat! Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
    case 'payment.rejected':
      return `Afsuski, tölovingiz rad etildi.${d.reason ? ` Sababi: ${sentence(d.reason)}` : ''} Iltimos, qaytadan urinib köring.` // i18n-ignore
    case 'payment.cancelled':
      return `Tölovingiz bekor qilindi.${d.reason ? ` Sababi: ${sentence(d.reason)}` : ''}` // i18n-ignore
    case 'coins.grant':
      return `Sizga ${count(d.coins)} ta tanga sovğa qilindi.${balance}` // i18n-ignore
    case 'promo.friday':
      return `Juma sovğasi! Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
    case 'referral.reward':
      return `Döstingiz sizning havolangiz orqali röyxatdan ötdi. Hisobingizga ${count(d.coins)} ta tanga qöşildi.` // i18n-ignore
    case 'support.done':
      return 'Qöllab-quvvatlaş xizmatidan sizga javob keldi.' // i18n-ignore
    case 'support.reply':
      // the team's own words are read out (when they are Uzbek)
      return d.reply && isUzbek(d.reply) ? `Qöllab-quvvatlaş xizmatidan javob. ${clip(d.reply)}` : 'Qöllab-quvvatlaş xizmatidan sizga javob keldi.' // i18n-ignore
    case 'announce': {
      // an announcement from the admin panel: its title and text, as written — when it is Uzbek
      const words = `${sentence(notice.title)} ${clip(notice.body)}`.trim()
      return words && isUzbek(words) ? `Sizga yangi xabar keldi. ${words}` : 'Sizga yangi xabar keldi.' // i18n-ignore
    }
    default:
      return 'Sizga yangi bildirişnoma keldi.' // i18n-ignore
  }
}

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

/** MP3 bytes → sound through the AudioContext the chime uses (unlocked by the first tap). */
function playThroughContext(bytes) {
  return new Promise((resolve, reject) => {
    unlockAudio()
    if (!audio) return reject(new Error('no audio context'))
    const done = (buffer) => {
      const src = audio.createBufferSource()
      src.buffer = buffer
      const gain = audio.createGain()
      gain.gain.value = 1
      src.connect(gain).connect(audio.destination)
      src.onended = resolve
      src.start(audio.currentTime + 0.05)
    }
    // older Safari only knows the callback form of decodeAudioData
    const p = audio.decodeAudioData(bytes, done, reject)
    if (p?.then) p.catch(reject)
  })
}

/** The spoken words, fetched while the chime plays. */
async function fetchSpeech(text) {
  const clean = String(text ?? '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 880)
  if (!clean || !(await hasUzVoice())) return null
  return postForBlob('/voice/tts', { text: clean, lang: 'uz', voice: 'm', rate: 1 })
}

async function say(text, chimeAt = 0) {
  let blob
  try {
    blob = await fetchSpeech(text)
  } catch {
    return
  }
  if (!blob) return
  // after the chime, never on top of it
  const wait = chimeAt + 650 - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  try {
    // the context the chime already plays through: allowed wherever the chime was heard
    await playThroughContext(await blob.arrayBuffer())
    return
  } catch {
    /* no Web Audio: try the audio element */
  }
  try {
    if (!voiceEl) return
    const url = URL.createObjectURL(blob)
    voiceEl.src = url
    voiceEl.onended = () => URL.revokeObjectURL(url)
    await voiceEl.play()
  } catch {
    /* autoplay refused: the chime has sounded already */
  }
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
      w.say = spokenUz(ev.notification)
      const id = ev.notification.id ?? String(Date.now())
      setItems((list) => [{ id, ...w }, ...list.filter((x) => x.id !== id)].slice(0, 3))
      chime(w.tone)
      // the words are fetched at once and read aloud right after the chime
      say(w.say, Date.now())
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
