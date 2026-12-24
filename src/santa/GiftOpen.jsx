// The gift dialog Qorbobo's box opens: a night sky with stars and snow, golden rays behind the box,
// «Sovğani oçiş» → the box shakes while the coins are taken, the lid flies off, light flashes,
// coins fountain out, confetti falls and the number counts up. A guest gets a sign-up invitation.
import { useEffect, useRef, useState } from 'react'
import { Gift, Sparkle, X } from '@phosphor-icons/react'
import GiftBox from './GiftBox.jsx'
import { CoinIcon } from '../components/Coins.jsx'
import { SIGNUP_BONUS } from '../coins.js'
import { claimFriday, claimNewYear } from '../promos.js'
import { formatNumber, t } from '../i18n/index.js'
import './santa.css'

/** A short bell arpeggio (after a tap, so the browser lets it play); quiet on purpose. */
function chime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ac = new AC()
    const out = ac.createGain()
    out.gain.value = 0.07
    out.connect(ac.destination)
    ;[1318.5, 1568, 2093, 2637, 3136].forEach((f, i) => {
      const at = ac.currentTime + i * 0.07
      for (const [mul, vol] of [[1, 1], [2.76, 0.25]]) {
        const o = ac.createOscillator()
        const g = ac.createGain()
        o.type = 'sine'
        o.frequency.value = f * mul
        g.gain.setValueAtTime(0, at)
        g.gain.linearRampToValueAtTime(vol, at + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, at + 1.3)
        o.connect(g).connect(out)
        o.start(at)
        o.stop(at + 1.4)
      }
    })
    setTimeout(() => ac.close?.(), 2200)
  } catch {
    /* no sound */
  }
}

/** Confetti on a canvas over the card: ribbons and dots, tumbling, for ~3.5 s. */
function confetti(canvas) {
  const ctx = canvas.getContext('2d')
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  const colors = ['#c6f432', '#ffd34d', '#ff4b5c', '#ffffff', '#7ce0ff', '#ffb02e']
  const bits = Array.from({ length: 150 }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.1
    const sp = 260 + Math.random() * 420
    return {
      x: w / 2 + (Math.random() - 0.5) * 30,
      y: h * 0.42,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      r: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 14,
      s: 5 + Math.random() * 6,
      c: colors[(Math.random() * colors.length) | 0],
      round: Math.random() < 0.3,
      flip: Math.random() * 6.28,
    }
  })
  const t0 = performance.now()
  let last = t0
  let raf
  const frame = (now) => {
    const dt = Math.min(0.033, (now - last) / 1000)
    last = now
    const age = (now - t0) / 1000
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    for (const b of bits) {
      b.vy += 620 * dt
      b.vx *= 1 - 1.6 * dt
      b.vy *= 1 - 1.2 * dt
      b.x += b.vx * dt + Math.sin(age * 3 + b.flip) * 18 * dt
      b.y += b.vy * dt
      b.r += b.vr * dt
      ctx.globalAlpha = Math.max(0, Math.min(1, 3.6 - age))
      ctx.fillStyle = b.c
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(b.r)
      if (b.round) {
        ctx.beginPath()
        ctx.arc(0, 0, b.s * 0.38, 0, 6.28)
        ctx.fill()
      } else ctx.fillRect(-b.s / 2, (-b.s / 4) * Math.abs(Math.cos(age * 6 + b.flip)), b.s, (b.s / 2) * Math.abs(Math.cos(age * 6 + b.flip)) + 0.5)
      ctx.restore()
    }
    if (age < 3.7) raf = requestAnimationFrame(frame)
    else ctx.clearRect(0, 0, w, h)
  }
  raf = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(raf)
}

function useCountUp(to, run, ms = 1000) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!run) return
    const t0 = performance.now()
    let raf
    const step = (now) => {
      const u = Math.min(1, (now - t0) / ms)
      setN(Math.round(to * (1 - Math.pow(1 - u, 3))))
      if (u < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, run, ms])
  return n
}

const COINS = Array.from({ length: 18 }, (_, i) => {
  const side = i % 2 ? 1 : -1
  return {
    x: side * (30 + ((i * 37) % 150)),
    y: -(150 + ((i * 53) % 120)),
    r: side * (180 + ((i * 71) % 360)),
    d: (i % 6) * 0.05,
    s: 18 + ((i * 7) % 14),
  }
})

const STARS = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 61) % 100,
  y: (i * 37) % 62,
  s: 1 + ((i * 13) % 3) * 0.6,
  d: ((i * 17) % 40) / 10,
}))

/**
 * gifts: [{ kind: 'ny' | 'friday', coins }] in this box (Qorbobo brings everything waiting in one);
 * or kind + coins for a single gift. onClose(taken) says whether the coins were taken.
 */
export default function GiftOpen({ gifts, kind = 'ny', coins, guest = false, onClose: close, onClaimed, onSignup }) {
  const list = gifts?.length ? gifts : [{ kind, coins }]
  const sum = list.reduce((n, g) => n + g.coins, 0)
  const [phase, setPhase] = useState('idle') // idle | shake | open | error
  const [got, setGot] = useState(null)
  const [error, setError] = useState('')
  const canvasRef = useRef(null)
  const btnRef = useRef(null)
  const shown = useCountUp(got?.coins ?? sum, phase === 'open', 1100)
  const ny = list.some((g) => g.kind === 'ny')
  const onClose = () => close?.(phase === 'open')

  useEffect(() => {
    btnRef.current?.focus({ preventScroll: true })
  }, [])
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  useEffect(() => {
    if (phase !== 'open' || !canvasRef.current) return
    return confetti(canvasRef.current)
  }, [phase])

  const openGift = async () => {
    if (guest) {
      onClose()
      onSignup?.()
      return
    }
    setPhase('shake')
    const started = Date.now()
    try {
      // every gift in the box; one already taken elsewhere does not spoil the rest
      let r = null
      let first = null
      for (const g of list) {
        try {
          const one = await (g.kind === 'ny' ? claimNewYear() : claimFriday())
          r = { coins: (r?.coins ?? 0) + one.coins, balance: one.balance }
        } catch (err) {
          first = first ?? err
        }
      }
      if (!r) throw first
      // let the shake finish: the anticipation is half the fun
      await new Promise((res) => setTimeout(res, Math.max(0, 900 - (Date.now() - started))))
      setGot(r)
      setPhase('open')
      chime()
      onClaimed?.(r)
    } catch (err) {
      setError(err.message || t('ak.error'))
      setPhase('error')
    }
  }

  const title = guest ? t('sn.guest.title') : phase === 'open' ? (ny ? t('sn.ny.gotTitle') : t('ak.pop.title')) : t('sn.title')
  const text = guest
    ? ny
      ? t('sn.guest.text', { bonus: SIGNUP_BONUS, coins: sum })
      : t('sn.guest.textFr', { bonus: SIGNUP_BONUS, coins: sum })
    : phase === 'open'
      ? t('ak.pop.gotText', { balance: formatNumber(got.balance) })
      : phase === 'error'
        ? error
        : ny
          ? t('sn.ny.text', { coins: sum })
          : t('sn.fr.text', { coins: sum })

  return (
    <div className="sg-scrim" onClick={phase === 'shake' ? undefined : onClose}>
      <div className={`sg-card ${phase} ${ny ? 'ny' : 'fr'}`} role="dialog" aria-modal="true" aria-labelledby="sg-title" onClick={(e) => e.stopPropagation()}>
        <div className="sg-sky" aria-hidden="true">
          <span className="sg-aurora a" />
          <span className="sg-aurora b" />
          <span className="sg-aurora c" />
          {STARS.map((s, i) => (
            <i key={i} className="sg-star" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s` }} />
          ))}
          <span className="sg-snow" />
          <span className="sg-snow far" />
          <span className="sg-hill" />
        </div>
        <canvas className="sg-confetti" ref={canvasRef} aria-hidden="true" />

        <button className="sg-x" onClick={onClose} aria-label={t('ak.close')} disabled={phase === 'shake'}>
          <X size={18} weight="bold" />
        </button>

        <span className={`sg-chip ${ny ? 'ny' : 'fr'}`}>
          <Sparkle size={13} weight="fill" /> {ny ? t('sn.ny.chip') : t('ak.friday.name')}
        </span>

        <div className="sg-stage" aria-hidden="true">
          <span className="sg-godrays" />
          <span className="sg-glow" />
          <span className="sg-flash" />
          <div className="sg-giftwrap">
            <GiftBox kind={ny ? 'ny' : 'friday'} size={168} />
          </div>
          {phase === 'open' && (
            <>
              <div className="sg-fountain">
                {COINS.map((c, i) => (
                  <span key={i} className="sg-fx" style={{ '--x': `${c.x}px`, '--d': `${c.d}s` }}>
                    <span className="sg-fy" style={{ '--y': `${c.y}px`, '--r': `${c.r}deg`, '--d': `${c.d}s` }}>
                      <CoinIcon size={c.s} />
                    </span>
                  </span>
                ))}
              </div>
              <div className="sg-amount">
                <b>+{shown}</b>
                <CoinIcon size={38} />
              </div>
            </>
          )}
        </div>

        <h2 id="sg-title">{title}</h2>
        <p className={phase === 'error' ? 'bad' : ''}>{text}</p>

        <div className="sg-actions">
          {phase === 'open' || phase === 'error' ? (
            <button ref={btnRef} className="sg-btn" onClick={onClose}>
              {phase === 'open' ? t('sn.thanks') : t('ak.close')}
            </button>
          ) : (
            <button ref={btnRef} className="sg-btn glow" onClick={openGift} disabled={phase === 'shake'}>
              <Gift size={20} weight="fill" /> {guest ? t('sn.guest.cta') : phase === 'shake' ? t('sn.opening') : t('sn.open')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
