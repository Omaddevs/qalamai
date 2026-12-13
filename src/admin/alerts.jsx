// Spoken alerts in the admin panel: a new payment receipt or a new donation is announced at once —
// a chime, then the Uzbek man's voice (POST /admin/voice, the presenter's Sardor), a card on screen
// and, when the tab is hidden, a system notification. Checked every 15 s while the panel is open.
// The first look only remembers what is already there: only rows that arrive later are announced.
import { useCallback, useEffect, useRef, useState } from 'react'
import { CreditCard, Heart, X } from 'lucide-react'
import { admin } from './api.js'

const ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const SOUND_KEY = 'qalam.admin.voiceAlerts'
const SPOKEN_KEY = 'qalam.admin.spoken' // ids already announced (shared by open tabs: each row is read once)
const EVERY = 15_000
export const NEW_PAYMENT = 'qalam-admin-new-payment'
export const NEW_DONATION = 'qalam-admin-new-donation'

const som = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/ /g, ' ')} söm`
// the voice reads Uzbek only: a name in Russian letters (or an e-mail) is left out
const sayName = (name) => {
  const x = String(name ?? '').trim()
  return x && x.length <= 40 && /^[\p{Script=Latin}\s'ʻʼ‘’`.-]+$/u.test(x) ? x : ''
}

/* ── sound ── */
let ctx = null
function unlock() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
  } catch {
    ctx = null
  }
}
const canSound = () => ctx?.state === 'running'

function chime(kind) {
  if (!canSound()) return
  const notes = kind === 'donation' ? [784, 987.8, 1174.7, 1568] : [523.3, 659.3, 784, 1046.5]
  const t0 = ctx.currentTime + 0.02
  notes.forEach((f, i) => {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = f
    const at = t0 + i * 0.12
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(0.35, at + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5)
    o.connect(g).connect(ctx.destination)
    o.start(at)
    o.stop(at + 0.55)
  })
}

async function voice(text) {
  const res = await fetch(`${ORIGIN}/api/v1/admin/voice`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) throw new Error(`voice ${res.status}`)
  return res.arrayBuffer()
}

function play(bytes) {
  return new Promise((resolve, reject) => {
    if (!canSound()) return reject(new Error('muted'))
    const done = (buffer) => {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const gain = ctx.createGain()
      gain.gain.value = 1.6
      src.connect(gain).connect(ctx.destination)
      src.onended = resolve
      src.start(ctx.currentTime + 0.03)
    }
    const p = ctx.decodeAudioData(bytes, done, reject)
    if (p?.then) p.catch(reject)
  })
}

// alerts that arrive together are read one after another
let queue = Promise.resolve()
/** Chime, then the words. Resolves to true when the voice was heard. */
function announce(kind, text) {
  const sound = voice(text).catch(() => null) // fetched at once, played after the chime
  const job = async () => {
    if (ctx?.state === 'suspended') await ctx.resume().catch(() => {})
    chime(kind)
    await new Promise((r) => setTimeout(r, 700))
    const bytes = await sound
    if (!bytes) return false
    return play(bytes).then(() => true, () => false)
  }
  const run = queue.then(job, job)
  queue = run.catch(() => {})
  return run
}

/** Each row is announced by one tab only. */
function claim(id) {
  try {
    const seen = JSON.parse(localStorage.getItem(SPOKEN_KEY) || '[]')
    if (seen.includes(id)) return false
    localStorage.setItem(SPOKEN_KEY, JSON.stringify([...seen, id].slice(-200)))
  } catch {
    /* private mode: announce anyway */
  }
  return true
}

function systemNotice(title, body, tag) {
  try {
    if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return
    const n = new Notification(title, { body, tag, icon: '/favicon.svg' })
    n.onclick = () => (window.focus(), n.close())
  } catch {
    /* not here */
  }
}

/** Words and a card for one new row. */
function paymentAlert(p) {
  const who = sayName(p.user?.name)
  const auto = p.status === 'approved' && p.decidedBy === 'auto'
  return {
    id: `pay:${p.id}`,
    kind: 'payment',
    page: 'payments',
    title: auto ? 'Yangi tölov — AI tasdiqladi' : 'Yangi tölov çeki keldi',
    body: `${p.user?.name || p.user?.email || 'Foydalanuvçi'} · ${som(p.amount)} · ${p.coins} coin`,
    say: auto
      ? `Yangi tölov keldi va avtomatik tasdiqlandi.${who ? ` ${who},` : ''} ${Math.round(p.amount)} söm.`
      : `Yangi tölov çeki keldi.${who ? ` ${who},` : ''} ${Math.round(p.amount)} söm. Iltimos, tekşirib tasdiqlang.`,
  }
}
function donationAlert(d) {
  const who = sayName(d.name || d.user?.name)
  return {
    id: `don:${d.id}`,
    kind: 'donation',
    page: 'donations',
    title: 'Yangi donat keldi! 💚',
    body: `${d.name || d.user?.name || 'Anonim'} · ${som(d.amount)}${d.message ? ` · «${String(d.message).slice(0, 80)}»` : ''}`,
    say: `Yangi donat keldi!${who ? ` ${who}` : ''} ${Math.round(d.amount)} söm yordam yubordi.`,
  }
}

/**
 * The on/off switch. Turning it on (a tap, so the browser lets sound play) says a test sentence at once,
 * so the admin hears the voice works; the result is shown as `test`: 'ok' | 'fail' | null.
 */
export function useSoundSetting() {
  const [on, setOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off')
  const [test, setTest] = useState(null)
  const toggle = () => {
    const next = !on
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
    setOn(next)
    setTest(null)
    if (!next) return
    unlock()
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {})
    announce('payment', 'Ovozli ogohlantiriş yoqildi. Yangi tölov çeki yoki donat kelsa, sizga darhol aytaman.').then((ok) => {
      setTest(ok ? 'ok' : 'fail')
      setTimeout(() => setTest(null), 8000)
    })
  }
  return [on, toggle, test]
}

/** The panel was opened before the last deploy: offers to load the new version (never reloads by itself). */
export function useNewVersion() {
  const [stale, setStale] = useState(false)
  useEffect(() => {
    const mine = [...document.scripts].map((x) => x.getAttribute('src')).find((x) => x && /\/assets\/.+\.js$/.test(x))
    if (!mine) return undefined
    const check = () =>
      fetch('/admin', { cache: 'no-store' })
        .then((r) => r.text())
        .then((html) => !html.includes(mine) && /\/assets\/[^"']+\.js/.test(html) && setStale(true))
        .catch(() => {})
    const id = setInterval(check, 5 * 60_000)
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return stale
}

/**
 * Watches payments and donations; returns the cards on screen, the waiting donations count,
 * and whether the browser still needs one tap before it may play sound.
 */
export function useAdminAlerts(soundOn) {
  const [cards, setCards] = useState([])
  const [donationsWaiting, setDonationsWaiting] = useState(0)
  const [needTap, setNeedTap] = useState(false)
  const known = useRef({ pay: null, don: null }) // null until the first look
  const soundRef = useRef(soundOn)
  soundRef.current = soundOn

  // browsers play sound only after a tap or a key on the page
  useEffect(() => {
    const on = () => {
      unlock()
      setNeedTap(false)
    }
    unlock()
    setNeedTap(!canSound())
    window.addEventListener('pointerdown', on, true)
    window.addEventListener('keydown', on, true)
    return () => {
      window.removeEventListener('pointerdown', on, true)
      window.removeEventListener('keydown', on, true)
    }
  }, [])

  const dismiss = useCallback((id) => setCards((c) => c.filter((x) => x.id !== id)), [])

  useEffect(() => {
    let live = true
    const fresh = (rows, key) => {
      const ids = rows.map((r) => r.id)
      if (!known.current[key]) {
        known.current[key] = new Set(ids)
        return []
      }
      const out = rows.filter((r) => !known.current[key].has(r.id))
      ids.forEach((id) => known.current[key].add(id))
      return out
    }
    const show = (alerts) => {
      if (!alerts.length || !live) return
      setCards((c) => [...alerts.reverse(), ...c].slice(0, 4))
      for (const a of alerts) {
        if (!claim(a.id)) continue
        if (soundRef.current) {
          if (canSound()) announce(a.kind, a.say)
          else setNeedTap(true)
        }
        systemNotice(a.title, a.body, a.id)
      }
    }
    const check = async () => {
      const [pays, dons] = await Promise.all([
        admin.payments({ status: 'all', limit: 15 }).catch(() => null),
        admin.donations({ status: 'all', limit: 15 }).catch(() => null),
      ])
      if (!live) return
      if (pays) {
        const added = fresh(pays.items ?? [], 'pay')
        if (added.length) window.dispatchEvent(new Event(NEW_PAYMENT))
        show(added.map(paymentAlert))
      }
      if (dons) {
        setDonationsWaiting(dons.counts?.pending ?? 0)
        const added = fresh(dons.items ?? [], 'don')
        if (added.length) window.dispatchEvent(new Event(NEW_DONATION))
        show(added.map(donationAlert))
      }
    }
    check()
    const id = setInterval(check, EVERY)
    const onFocus = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      live = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])

  // a card closes by itself after a minute
  useEffect(() => {
    if (!cards.length) return undefined
    const id = setTimeout(() => setCards((c) => c.slice(0, -1)), 60_000)
    return () => clearTimeout(id)
  }, [cards])

  return { cards, dismiss, donationsWaiting, needTap }
}

/** Cards in the top-right corner: tap to open the page. */
export function AlertCards({ cards, dismiss, go, needTap, soundOn, test, stale }) {
  if (!cards.length && !(needTap && soundOn) && !test && !stale) return null
  return (
    <div className="ad-alerts" aria-live="polite">
      {stale && (
        <div className="ad-alert hint">
          <button className="ad-alert-main" onClick={() => window.location.reload()}>
            <span className="ad-alert-text">
              <b>Panelning yangi versiyasi bor</b>
              <span>Yangilaş uçun şu yerga bosing</span>
            </span>
          </button>
        </div>
      )}
      {test === 'ok' && (
        <div className="ad-alert payment">
          <span className="ad-alert-main">
            <span className="ad-alert-text">
              <b>🔊 Ovozli ogohlantiriş yoqildi</b>
              <span>Yangi çek yoki donat kelsa, ovoz bilan aytiladi</span>
            </span>
          </span>
        </div>
      )}
      {test === 'fail' && (
        <div className="ad-alert hint">
          <span className="ad-alert-main">
            <span className="ad-alert-text">
              <b>Ovoz eşitilmadi</b>
              <span>Signal çalinadi, lekin ovoz xizmati javob bermadi. Kompyuter ovozini tekşiring yoki birozdan keyin qayta yoqing.</span>
            </span>
          </span>
        </div>
      )}
      {needTap && soundOn && (
        <div className="ad-alert hint">
          <span>🔊 Ovozli ogohlantiriş uçun sahifaning istalgan joyini bir marta bosing</span>
        </div>
      )}
      {cards.map((c) => (
        <div key={c.id} className={`ad-alert ${c.kind}`} role="status">
          <button className="ad-alert-main" onClick={() => (go(c.page), dismiss(c.id))}>
            <span className="ad-alert-ico">{c.kind === 'donation' ? <Heart size={18} /> : <CreditCard size={18} />}</span>
            <span className="ad-alert-text">
              <b>{c.title}</b>
              <span>{c.body}</span>
            </span>
          </button>
          <button className="ad-alert-x" onClick={() => dismiss(c.id)} aria-label="Yopiş">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}
