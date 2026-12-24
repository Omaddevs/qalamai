// Qorbobo over the site in the New Year season: the sleigh (public/santa/qorbobo.webm, a clip with
// a transparent background) flies across the screen on a curve, leaves glittering gold dust and,
// when a gift is waiting (Yangi yil sovğasi, Juma sovğasi), throws the box down. The box tumbles
// into a dock in the corner, bounces, glows and opens the gift dialog (GiftOpen.jsx) when tapped.
//
// - The clip: VP9 with alpha plays in Chrome, Edge, Firefox and Android; WebKit (Safari, every iOS
//   browser) does not show WebM alpha, so it gets an animated WebP of the same clip.
// - With no gift waiting he still flies by now and then (ambient, at most a few times a session).
// - prefers-reduced-motion: no flight, the boxes simply appear in the dock.
// - Everything is drawn in a fixed, click-through layer; only the dock's boxes take clicks.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from '@phosphor-icons/react'
import { lazy } from '../lib/lazy.js'
import GiftBox from './GiftBox.jsx'
import { CoinIcon } from '../components/Coins.jsx'
import { t } from '../i18n/index.js'
import './santa.css'

const GiftOpen = lazy(() => import('./GiftOpen.jsx'))

const SRC = { webm: '/santa/qorbobo.webm', webp: '/santa/qorbobo.webp' }
const RATIO = 401 / 600
/** Where the sleigh sits in the clip's frame, and the line the gold dust streams from. */
const ANCHOR = { x: 0.53, y: 0.6 }
const TRAIL = [
  { x: 0.6, y: 0.68 },
  { x: 0.84, y: 0.84 },
]
/** The clip flies up and to the left at about this angle (degrees, screen coordinates). */
const HEADING = (Math.atan2(-0.57, -1) * 180) / Math.PI

const HIDE_KEY = 'qalam.santa.hide'
const AMBIENT_KEY = 'qalam.santa.ambient'
const AMBIENT_MAX = 3

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const readList = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || '[]')
  } catch {
    return []
  }
}
const writeList = (key, v) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage unavailable */
  }
}

/* ───────── the clip (one element for the whole visit) ───────── */

const needsWebp = () => {
  const ua = navigator.userAgent
  if (/iP(hone|ad|od)/.test(ua)) return true
  if (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Android|Edg|OPR|Firefox/.test(ua)) return true
  return !document.createElement('video').canPlayType('video/webm; codecs="vp09.00.10.08"')
}

let media = null
function getMedia() {
  if (media) return media
  let el
  let ready
  if (needsWebp()) {
    el = new Image()
    el.decoding = 'async'
    el.alt = ''
    el.src = SRC.webp
    ready = el.decode ? el.decode().then(() => el) : new Promise((res, rej) => ((el.onload = () => res(el)), (el.onerror = rej)))
  } else {
    el = document.createElement('video')
    el.muted = true
    el.loop = true
    el.playsInline = true
    el.setAttribute('muted', '')
    el.setAttribute('playsinline', '')
    el.setAttribute('aria-hidden', 'true')
    el.preload = 'auto'
    el.src = SRC.webm
    ready = new Promise((res, rej) => {
      if (el.readyState >= 3) return res(el)
      el.addEventListener('canplaythrough', () => res(el), { once: true })
      el.addEventListener('error', rej, { once: true })
      el.load()
    })
  }
  el.className = 'sg-clip'
  el.draggable = false
  media = { el, ready }
  ready.catch(() => (media = null))
  return media
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

/* ───────── gold dust (one canvas, screen coordinates) ───────── */

function makeDust(canvas) {
  const ctx = canvas.getContext('2d')
  const parts = []
  let raf = 0
  let dpr = 1
  let keep = 0 // > 0 while something feeds the dust
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  {
    const g = sprite.getContext('2d')
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,250,225,1)')
    grad.addColorStop(0.18, 'rgba(255,214,102,.95)')
    grad.addColorStop(0.45, 'rgba(255,170,30,.35)')
    grad.addColorStop(1, 'rgba(255,150,0,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
  }
  const size = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(innerWidth * dpr)
    canvas.height = Math.round(innerHeight * dpr)
  }
  size()
  window.addEventListener('resize', size)

  let last = performance.now()
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.age += dt
      if (p.age >= p.life) {
        parts.splice(i, 1)
        continue
      }
      p.vy += p.g * dt
      p.vx *= 1 - 0.9 * dt
      p.x += p.vx * dt + Math.sin(p.age * p.wf + p.ph) * p.wob * dt
      p.y += p.vy * dt
      const k = p.age / p.life
      const fade = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88
      const tw = 0.55 + 0.45 * Math.sin(p.age * p.tf + p.ph)
      const a = clamp(fade * tw, 0, 1)
      const r = p.r * (1 - k * 0.35)
      ctx.globalAlpha = a
      ctx.drawImage(sprite, p.x - r * 3, p.y - r * 3, r * 6, r * 6)
      if (p.star) {
        // four-point twinkle
        const L = r * (4 + 3 * tw)
        ctx.globalAlpha = a * 0.9
        ctx.strokeStyle = '#fff6d6'
        ctx.lineWidth = Math.max(0.8, r * 0.35)
        ctx.beginPath()
        ctx.moveTo(p.x - L, p.y)
        ctx.lineTo(p.x + L, p.y)
        ctx.moveTo(p.x, p.y - L)
        ctx.lineTo(p.x, p.y + L)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
    if (parts.length || keep > 0) raf = requestAnimationFrame(frame)
    else raf = 0
  }
  const wake = () => {
    if (!raf) {
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
  }
  return {
    /** A puff of dust at (x, y). `kind`: 'trail' (sleigh), 'gift' (falling box), 'burst' (landing). */
    emit(x, y, n, kind = 'trail', vx0 = 0, vy0 = 0) {
      for (let i = 0; i < n && parts.length < 900; i++) {
        const burst = kind === 'burst'
        const ang = Math.random() * Math.PI * 2
        const sp = burst ? 60 + Math.random() * 220 : 6 + Math.random() * 26
        parts.push({
          x: x + (burst ? 0 : (Math.random() - 0.5) * 10),
          y: y + (burst ? 0 : (Math.random() - 0.5) * 10),
          vx: vx0 + Math.cos(ang) * sp,
          vy: vy0 + Math.sin(ang) * sp - (burst ? 80 : 0),
          g: burst ? 260 : 22 + Math.random() * 30,
          age: 0,
          life: (kind === 'trail' ? 1.4 : burst ? 0.9 : 1) + Math.random() * (kind === 'trail' ? 1.8 : 0.8),
          r: (kind === 'gift' ? 1.4 : 1.1) + Math.random() * (burst ? 2.2 : 2.4),
          star: Math.random() < (kind === 'trail' ? 0.09 : 0.16),
          wob: 10 + Math.random() * 24,
          wf: 1.5 + Math.random() * 3,
          tf: 7 + Math.random() * 12,
          ph: Math.random() * 6.3,
        })
      }
      wake()
    },
    hold: (on) => {
      keep = Math.max(0, keep + (on ? 1 : -1))
      if (on) wake()
    },
    stop() {
      cancelAnimationFrame(raf)
      raf = 0
      window.removeEventListener('resize', size)
    },
  }
}

/* ───────── the path ───────── */

const bez = (P, u) => {
  const v = 1 - u
  const a = v * v * v
  const b = 3 * v * v * u
  const c = 3 * v * u * u
  const d = u * u * u
  return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]]
}
const bezD = (P, u) => {
  const v = 1 - u
  const a = 3 * v * v
  const b = 6 * v * u
  const c = 3 * u * u
  return [a * (P[1][0] - P[0][0]) + b * (P[2][0] - P[1][0]) + c * (P[3][0] - P[2][0]), a * (P[1][1] - P[0][1]) + b * (P[2][1] - P[1][1]) + c * (P[3][1] - P[2][1])]
}

/* ───────── one box falling from the sleigh into its dock slot ───────── */

function Faller({ item, slot, dust, onDone }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    const target = slot()
    if (!el || !target) return onDone()
    const r = target.getBoundingClientRect()
    const tx = r.left + r.width / 2
    const ty = r.top + r.height / 2
    const { x: fx, y: fy } = item.from
    const dur = 1500
    const spin = (fx < tx ? 1 : -1) * (360 + Math.random() * 180)
    const t0 = performance.now()
    let raf
    let lastEmit = 0
    const step = (now) => {
      const u = clamp((now - t0) / dur, 0, 1)
      const ex = 1 - (1 - u) * (1 - u)
      const x = fx + (tx - fx) * ex
      const y = fy + (ty - fy) * u * u - 150 * 4 * u * (1 - u) * (1 - u)
      const rot = spin * (1 - ex)
      const s = 0.3 + 0.7 * Math.min(1, u * 1.5)
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${rot}deg) scale(${s})`
      if (now - lastEmit > 16) {
        dust?.emit(x, y, 3, 'gift')
        lastEmit = now
      }
      if (u < 1) raf = requestAnimationFrame(step)
      else {
        dust?.emit(tx, ty + r.height * 0.35, 46, 'burst')
        onDone()
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="sg-faller" ref={ref} aria-hidden="true">
      <GiftBox kind={item.kind === 'friday' ? 'friday' : 'ny'} size={item.size} />
    </div>
  )
}

/* ───────── the sky ───────── */

/**
 * gifts:   [{ kind: 'ny' | 'friday', coins }] waiting for this account (or a guest's teaser box)
 * guest:   a visitor without an account (landing): the box invites to sign up (onSignup)
 * ambient: fly by now and then even with no gift (snow switched on)
 */
export default function SantaSky({ gifts = [], guest = false, ambient = false, phone = false, onClaimed, onSignup }) {
  const layerRef = useRef(null)
  const nightRef = useRef(null)
  const canvasRef = useRef(null)
  const dustRef = useRef(null)
  const flying = useRef(false)
  const dropped = useRef(new Set())
  const dir = useRef(-1)
  const slots = useRef({})
  const [items, setItems] = useState([]) // [{ kind, coins, phase: 'fall' | 'land', from, size }]
  const [hidden, setHidden] = useState(() => readList(HIDE_KEY))
  const [open, setOpen] = useState(null) // { kind, coins } of the gift being opened
  const [bubble, setBubble] = useState(false)
  const boxSize = phone ? 62 : 76

  useEffect(() => {
    const dust = makeDust(canvasRef.current)
    dustRef.current = dust
    return () => dust.stop()
  }, [])

  const land = useCallback((kinds) => {
    setItems((list) => {
      const have = new Set(list.map((i) => i.kind))
      const add = kinds.filter((k) => !have.has(k.kind)).map((k) => ({ ...k, phase: 'land', size: boxSize }))
      return add.length ? [...list, ...add] : list
    })
    setBubble(true)
  }, [boxSize])

  /** One pass of the sleigh; `drops` are the gifts it throws down on the way. */
  const fly = useCallback(
    async (drops = []) => {
      if (flying.current) return false
      if (reducedMotion()) {
        if (drops.length) land(drops)
        return true
      }
      flying.current = true
      const dust = dustRef.current
      let m
      try {
        m = getMedia()
        await withTimeout(m.ready, 9000)
      } catch {
        flying.current = false
        if (drops.length) land(drops)
        return true
      }
      const layer = layerRef.current
      if (!layer) {
        flying.current = false
        return false
      }
      const d = dir.current
      dir.current = -d
      const vw = innerWidth
      const vh = innerHeight
      const W = phone ? Math.min(vw * 0.92, 430) : clamp(vw * 0.4, 360, 620)
      const H = W * RATIO
      const sleigh = document.createElement('div')
      sleigh.className = 'sg-sleigh'
      sleigh.style.width = `${W}px`
      sleigh.style.height = `${H}px`
      sleigh.style.transformOrigin = `${ANCHOR.x * 100}% ${ANCHOR.y * 100}%`
      sleigh.appendChild(m.el)
      layer.style.transform = d > 0 ? 'scaleX(-1)' : ''
      layer.appendChild(sleigh)
      try {
        m.el.currentTime = 0
        await m.el.play?.()
      } catch {
        /* a still frame is fine too */
      }
      // path in the clip's own direction (right → left, rising); mirrored as a whole for left → right
      const P = phone
        ? [
            [vw + 0.55 * W, vh * 0.6],
            [vw * 0.66, vh * 0.44],
            [vw * 0.36, vh * 0.34],
            [-0.6 * W, vh * 0.16],
          ]
        : [
            [vw + 0.55 * W, vh * 0.86],
            [vw * 0.7, vh * 0.5],
            [vw * 0.32, vh * 0.3],
            [-0.6 * W, vh * 0.1],
          ]
      const dur = phone ? 6400 : 7800
      const dropAt = drops.map((_, i) => 0.42 + i * 0.1)
      const thrown = new Set()
      const toScreen = (x) => (d > 0 ? vw - x : x)
      const night = nightRef.current
      dust.hold(true)
      await new Promise((resolve) => {
        const t0 = performance.now()
        let prev = null
        const step = (now) => {
          const u = clamp((now - t0) / dur, 0, 1)
          const sm = u * u * (3 - 2 * u)
          const e = u * 0.5 + sm * 0.5
          const [x, y] = bez(P, e)
          const [dx, dy] = bezD(P, e)
          const ang = (Math.atan2(dy, dx) * 180) / Math.PI
          const rot = clamp(ang - HEADING, -14, 14)
          const bob = Math.sin((now / 1000) * Math.PI * 1.8) * 5
          const s = 0.88 + 0.16 * Math.sin(Math.PI * e)
          sleigh.style.transform = `translate3d(${x - ANCHOR.x * W}px, ${y - ANCHOR.y * H + bob}px, 0) rotate(${rot}deg) scale(${s})`
          if (night) night.style.opacity = String(Math.sin(Math.PI * clamp(u * 1.15, 0, 1)) * 1)
          // gold dust from the back of the sleigh, along the clip's own trail
          const vx = prev ? (x - prev[0]) * 60 : 0
          const vy = prev ? (y - prev[1]) * 60 : 0
          prev = [x, y]
          for (let i = 0; i < (phone ? 3 : 5); i++) {
            const k = Math.random()
            const px = x + ((TRAIL[0].x + (TRAIL[1].x - TRAIL[0].x) * k) - ANCHOR.x) * W * s
            const py = y + ((TRAIL[0].y + (TRAIL[1].y - TRAIL[0].y) * k) - ANCHOR.y) * H * s + bob
            dust.emit(toScreen(px), py, 1, 'trail', (d > 0 ? -vx : vx) * 0.08, vy * 0.08)
          }
          dropAt.forEach((at, i) => {
            if (e >= at && !thrown.has(i)) {
              thrown.add(i)
              const from = { x: toScreen(x + 0.02 * W), y: y + 0.06 * H + bob }
              dust.emit(from.x, from.y, 30, 'burst')
              setItems((list) => (list.some((it) => it.kind === drops[i].kind) ? list : [...list, { ...drops[i], phase: 'fall', from, size: boxSize }]))
            }
          })
          if (u < 1) requestAnimationFrame(step)
          else resolve()
        }
        requestAnimationFrame(step)
      })
      dust.hold(false)
      if (night) night.style.opacity = '0'
      m.el.pause?.()
      sleigh.remove()
      layer.style.transform = ''
      flying.current = false
      return true
    },
    [phone, land, boxSize],
  )

  // gifts waiting: he comes with them shortly after the page settles
  const waiting = useMemo(() => gifts.filter((g) => !hidden.includes(g.kind)), [gifts, hidden])
  const waitingKey = waiting.map((g) => g.kind).join(',')
  useEffect(() => {
    const go = waiting.filter((g) => !dropped.current.has(g.kind))
    if (!go.length) return
    let live = true
    let timer
    const tryFly = () => {
      if (!live) return
      if (document.visibilityState !== 'visible' || flying.current) {
        timer = setTimeout(tryFly, 1200)
        return
      }
      go.forEach((g) => dropped.current.add(g.kind))
      fly(go)
    }
    timer = setTimeout(tryFly, 2200)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingKey, fly])

  // no gift: he still flies by now and then
  useEffect(() => {
    if (!ambient || reducedMotion()) return
    let live = true
    let timer
    const plan = (ms) => {
      timer = setTimeout(async () => {
        if (!live) return
        const n = Number(sessionStorage.getItem(AMBIENT_KEY) || 0)
        if (n >= AMBIENT_MAX) return
        if (document.visibilityState === 'visible' && !flying.current) {
          try {
            sessionStorage.setItem(AMBIENT_KEY, String(n + 1))
          } catch {
            /* storage unavailable */
          }
          await fly([])
        }
        if (live) plan(95_000 + Math.random() * 70_000)
      }, ms)
    }
    plan(waiting.length ? 40_000 : 7000)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ambient, fly])

  // the bubble over the dock says where the gift went, then steps aside
  useEffect(() => {
    if (!bubble) return
    const id = setTimeout(() => setBubble(false), 6500)
    return () => clearTimeout(id)
  }, [bubble])

  // a gift that is no longer waiting (taken in another tab or in «Aksiyalar») leaves the dock
  useEffect(() => {
    const kinds = new Set(gifts.map((g) => g.kind))
    setItems((list) => (list.every((i) => kinds.has(i.kind)) ? list : list.filter((i) => kinds.has(i.kind))))
  }, [gifts])

  const hide = (kind) => {
    const next = [...new Set([...hidden, kind])]
    writeList(HIDE_KEY, next)
    setHidden(next)
    setItems((list) => list.filter((i) => i.kind !== kind))
  }

  const docked = items.filter((i) => !hidden.includes(i.kind))
  // the dialog keeps its own copy: the gift leaves `gifts` as soon as it is taken, mid-celebration
  const current = open

  return (
    <>
      <div className="sg-night" ref={nightRef} aria-hidden="true" />
      <canvas className="sg-dust" ref={canvasRef} aria-hidden="true" />
      <div className="sg-layer" ref={layerRef} aria-hidden="true" />

      {docked.length > 0 && (
        <div className={`sg-dock ${phone ? 'phone' : ''}`}>
          {bubble && docked.some((i) => i.phase === 'land') && (
            <div className="sg-bubble" role="status">
              {t('sn.bubble')}
            </div>
          )}
          {docked.map((it) => (
            <div key={it.kind} className={`sg-slot ${it.phase}`} ref={(el) => (slots.current[it.kind] = el)} style={{ '--sz': `${it.size}px` }}>
              <button
                type="button"
                className={`sg-gift ${it.kind}`}
                onClick={() => setOpen({ kind: it.kind, coins: it.coins })}
                aria-label={t('sn.giftAria', { coins: it.coins })}
                title={t('sn.giftAria', { coins: it.coins })}
                tabIndex={it.phase === 'land' ? 0 : -1}
              >
                <span className="sg-halo" />
                <span className="sg-rays" />
                <GiftBox kind={it.kind === 'friday' ? 'friday' : 'ny'} size={it.size} />
                <span className="sg-tag">
                  +{it.coins} <CoinIcon size={14} />
                </span>
                <span className="sg-ring" />
              </button>
              <button type="button" className="sg-hide" onClick={() => hide(it.kind)} aria-label={t('sn.hide')} title={t('sn.hide')} tabIndex={it.phase === 'land' ? 0 : -1}>
                <X size={11} weight="bold" />
              </button>
            </div>
          ))}
        </div>
      )}

      {items
        .filter((i) => i.phase === 'fall')
        .map((it) => (
          <Faller
            key={`f-${it.kind}`}
            item={it}
            dust={dustRef.current}
            slot={() => slots.current[it.kind]}
            onDone={() => {
              setItems((list) => list.map((x) => (x.kind === it.kind ? { ...x, phase: 'land' } : x)))
              setBubble(true)
            }}
          />
        ))}

      {current && (
        <Suspense fallback={null}>
          <GiftOpen
            kind={current.kind}
            coins={current.coins}
            guest={guest}
            onSignup={onSignup}
            onClose={() => setOpen(null)}
            onClaimed={(r) => {
              setItems((list) => list.filter((i) => i.kind !== current.kind))
              onClaimed?.(current.kind, r)
            }}
          />
        </Suspense>
      )}
    </>
  )
}
