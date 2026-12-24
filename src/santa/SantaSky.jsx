// Qorbobo over the site: when a gift is waiting (Juma sovğasi on a Friday, Yangi yil sovğasi once the
// admin has switched it on) the 3D sleigh (qorbobo3d.js, three.js) flies across the screen with the
// music (public/santa/qorbobo.mp3, quiet), throws down one 3D gift box with
// everything that is waiting in it, and leaves. Tapping the box opens the gift dialog (GiftOpen.jsx).
//
// - Music: autoplay is tried; when the browser blocks sound (no tap on the page yet) he waits for the
//   first tap or key and then comes with the song. A small button mutes it (remembered).
// - Pace: his own (0.7–1× the bundle's speed) over the on-screen stretch of his loop, about two
//   rounds of the song (it loops and fades out as he leaves).
// - Once per gift set in a visit; later in the same visit (or with no WebGL, or reduced motion, or
//   flights switched off in Sozlamalar) the box simply waits in the corner (the DOM dock below).
// - With no gift (ambient) he still flies by: when a visit starts and then every hour.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SpeakerHigh, SpeakerSlash, X } from '@phosphor-icons/react'
import { lazy } from '../lib/lazy.js'
import GiftBox from './GiftBox.jsx'
import { CoinIcon } from '../components/Coins.jsx'
import { t } from '../i18n/index.js'
import { santaMuted, setSantaMuted, useSantaPrefs } from './prefs.js'
import './santa.css'

const GiftOpen = lazy(() => import('./GiftOpen.jsx'))

const MUSIC = '/santa/qorbobo.mp3'
const VOLUME = 0.32
const FLOWN_KEY = 'qalam.santa.flown'
const HIDE_KEY = 'qalam.santa.hide'
const LAST_KEY = 'qalam.santa.last'
const ENTRY_KEY = 'qalam.santa.entry'
const EVERY_MS = 3600_000
/** When in his flight he may throw the box (inst.drop() also checks he is on screen). */
const DROP_FROM = 0.12
const DROP_TO = 0.8
/** How long he waits for the first tap (so the song can start with him) before flying silently. */
const WAIT_TAP_MS = 30_000

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const session = {
  get: (k) => {
    try {
      return sessionStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      sessionStorage.setItem(k, v)
    } catch {
      /* storage unavailable */
    }
  },
}
const isMuted = santaMuted
const lastFlight = () => {
  try {
    return Number(localStorage.getItem(LAST_KEY) || 0)
  } catch {
    return 0
  }
}

/** The music, ready to play: { a: the element or null, d: its duration in seconds }. */
function loadMusic() {
  const a = new Audio()
  a.preload = 'auto'
  a.src = MUSIC
  a.volume = 0
  return new Promise((res) => {
    const dur = () => (isFinite(a.duration) && a.duration > 3 ? a.duration : 12)
    if (a.readyState >= 1) return res({ a, d: dur() })
    a.addEventListener('loadedmetadata', () => res({ a, d: dur() }), { once: true })
    a.addEventListener('error', () => res({ a: null, d: 12 }), { once: true })
    setTimeout(() => res({ a: a.readyState >= 1 ? a : null, d: dur() }), 6000)
  })
}

/**
 * The part of his path he is on screen in: { f0, f1 } as parts of the loop, from a little before
 * he first enters to a little after he last leaves (sampled once; positions are deterministic).
 */
function onScreenStretch(inst) {
  const { S, sl, deer, C } = inst._t
  const seen = []
  const N = 120
  for (let i = 0; i <= N; i++) {
    const f = i / N
    inst._t.seek(f)
    inst._step(1e-4)
    S.updateMatrixWorld(true)
    C.updateMatrixWorld(true)
    // the sleigh or the lead reindeer inside the screen (positions in the scene, not the parent's)
    const on = [sl, deer[0].root].some((o) => {
      const v = o.getWorldPosition(o.position.clone()).project(C)
      return v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.1
    })
    if (on) seen.push(f)
  }
  if (!seen.length) return { f0: 0, f1: 1 }
  // his first pass: from entering to leaving (a short dip out of the edge does not end it)
  let last = seen[0]
  for (const f of seen) {
    if (f - last > 0.06) break
    last = f
  }
  return { f0: Math.max(0, seen[0] - 0.04), f1: Math.min(1, last + 0.04) }
}

/**
 * gifts:  [{ kind: 'ny' | 'friday', coins }] waiting for this account (or a guest's teaser)
 * guest:  a visitor without an account (landing): the box invites to sign up (onSignup)
 * ambient: fly at all (the user's switch); without a gift he flies on entry and every hour
 */
export default function SantaSky({ gifts = [], guest = false, phone = false, ambient = true, onClaimed, onSignup }) {
  const [hidden, setHidden] = useState(() => session.get(HIDE_KEY) === '1')
  const [dock, setDock] = useState(false) // the DOM box in the corner
  const [hit, setHit] = useState(null) // { x, y, r } of the 3D box resting on screen
  const [open, setOpen] = useState(null) // the gifts being opened (own copy: they leave `gifts` when taken)
  const [music, setMusic] = useState(null) // 'on' | 'off' while he flies
  const [hint, setHint] = useState(false)
  const sky = useRef(null) // { stop, pop, mute }
  const flying = useRef(false)
  const cancelWait = useRef(null) // stop waiting for the first tap

  const waiting = useMemo(() => (hidden ? [] : gifts), [gifts, hidden])
  const key = waiting.map((g) => g.kind).join('+')
  const total = waiting.reduce((n, g) => n + g.coins, 0)

  const openGift = useCallback(() => {
    if (!waiting.length) return
    setOpen(waiting.map((g) => ({ ...g })))
    setHint(false)
  }, [waiting])
  const openRef = useRef(openGift)
  openRef.current = openGift

  /* ───────── one flight ───────── */
  const fly = useCallback(async (withGift = true) => {
    if (reducedMotion() || flying.current) return false
    flying.current = true
    const fail = () => {
      flying.current = false
      return false
    }
    let Q
    try {
      Q = (await import('./qorbobo3d.js')).default
    } catch {
      return fail()
    }
    const { a, d } = await loadMusic()
    if (a) a.loop = true // a flight is longer than one round of the song

    // Browsers let sound start only after the visitor has tapped or pressed a key on the page.
    // Try at once; if it is blocked, he waits for that first tap and then comes with the music
    // (play() runs inside the tap itself — iOS needs that). No tap in a while: he flies silently.
    const gestures = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
    let playing = false
    if (a && !isMuted()) {
      try {
        a.volume = 0
        await a.play()
        playing = true
      } catch {
        const got = await new Promise((res) => {
          const off = () => gestures.forEach((e) => window.removeEventListener(e, onTap, true))
          function onTap() {
            off()
            clearTimeout(timer)
            a.currentTime = 0
            a.play().then(() => res(true), () => res(false))
          }
          const timer = setTimeout(() => (off(), res(false)), WAIT_TAP_MS)
          gestures.forEach((e) => window.addEventListener(e, onTap, true))
          cancelWait.current = () => (off(), clearTimeout(timer), res(null))
        })
        cancelWait.current = null
        if (got === null) return fail() // the page went away while he waited
        playing = got
      }
    }
    try {
      localStorage.setItem(LAST_KEY, String(Date.now()))
    } catch {
      /* storage unavailable */
    }

    const tabbar = phone ? document.querySelector('.mx-tabbar') : null
    tabbar?.setAttribute('data-qorbobo-land', '')
    let inst = null
    try {
      inst = Q.start({ gifts: false, keep: 1e9, maxGifts: 3, zIndex: 66, size: phone ? 1.05 : 1, sparkles: phone ? 0.8 : 1, startAt: 0 })
    } catch {
      inst = null
    }
    if (!inst) {
      tabbar?.removeAttribute('data-qorbobo-land')
      a?.pause()
      return fail()
    }

    // His loop goes in and out of the screen (and away into the depth). Find the stretch where he
    // is on screen — from just before he enters to just after he leaves — and fly only that.
    const { f0, f1 } = onScreenStretch(inst)
    // his own pace, about two rounds of the song; never hurried
    const span = (f1 - f0) * inst.len()
    const speed = clamp(span / (2 * d * inst.base()), 0.7, 1)
    const dur = span / (speed * inst.base())
    inst.options.speed = speed
    inst._t.seek(f0)
    if (import.meta.env.DEV) window.__santaFlight = { f0, f1, speed, dur, d }

    let raf = 0
    let live = true
    const t0 = performance.now()
    let dropped = !withGift // an ambient flight throws nothing
    let ended = false
    let pauseAt = 0
    const elapsed = () => (performance.now() - t0) / 1000
    if (playing) setMusic('on')
    else if (a && isMuted()) setMusic('off')

    // still silent (blocked, or muted then switched on): a tap starts the song mid-flight
    const startMusic = async () => {
      if (!a || isMuted() || playing || ended) return
      try {
        a.currentTime = elapsed() % d
        await a.play()
        playing = true
        setMusic('on')
      } catch {
        /* still blocked */
      }
    }
    const onGesture = () => startMusic()
    gestures.forEach((e) => window.addEventListener(e, onGesture, { capture: true, passive: true }))
    const onPop = () => openRef.current()
    window.addEventListener('qorbobo:gift', onPop)
    const wake = () => {
      if (!live) return
      inst.resume()
      pauseAt = performance.now() + 700
      if (!raf) raf = requestAnimationFrame(tick)
    }
    window.addEventListener('resize', wake)

    const cleanup = () => {
      if (!live) return
      live = false
      cancelAnimationFrame(raf)
      gestures.forEach((e) => window.removeEventListener(e, onGesture, { capture: true }))
      window.removeEventListener('qorbobo:gift', onPop)
      window.removeEventListener('resize', wake)
      tabbar?.removeAttribute('data-qorbobo-land')
      a?.pause()
      inst.stop()
      sky.current = null
      flying.current = false
      setHit(null)
      setMusic(null)
    }

    function tick() {
      raf = 0
      if (!live) return
      const time = elapsed()
      const p = time / dur // 0 … 1 through his stretch
      if (!ended) {
        if (p >= 1) {
          ended = true
          inst.options.speed = 0
          inst._t.seek(0) // the loop's start is off screen: he has gone
          a?.pause()
          setMusic(null)
          gestures.forEach((e) => window.removeEventListener(e, onGesture, { capture: true }))
          pauseAt = performance.now() + 2600 // let the gold dust settle
          if (!dropped) {
            dropped = true
            setDock(true)
          }
        } else {
          inst._t.seek(f0 + (f1 - f0) * p)
          if (a && playing) a.volume = clamp(VOLUME * Math.min(1, time / 0.8, (dur - time) / 1.8), 0, 1) // quiet, in and out softly
          if (!dropped && p >= DROP_FROM && p <= DROP_TO && inst.drop()) {
            dropped = true
            setTimeout(() => live && setHint(true), 1800)
          }
          if (!dropped && p > DROP_TO) {
            dropped = true
            setDock(true) // he never got a clear spot: the box waits in the corner
          }
        }
      }
      // a box resting on screen gets a real button over it
      const box = inst.list()[0]
      if (box?.rest) {
        const n = { x: Math.round(box.x), y: Math.round(box.y), r: Math.round(Math.max(30, box.s * 0.9)) }
        setHit((h) => (h && h.x === n.x && h.y === n.y && h.r === n.r ? h : n))
      }
      // nothing moves any more: stop drawing (the last frame stays on the canvas)
      if (ended && performance.now() > pauseAt && (!box || box.rest)) {
        if (!box) return cleanup()
        inst.pause()
        return
      }
      raf = requestAnimationFrame(tick)
    }

    sky.current = {
      stop: cleanup,
      /** open the resting box with its burst, then take the canvas away */
      pop() {
        if (!live) return
        inst.resume()
        inst.pop()
        setHit(null)
        setTimeout(cleanup, 1400)
      },
      mute(on) {
        if (!a) return
        if (on) {
          a.pause()
          playing = false
        } else startMusic()
      },
    }
    raf = requestAnimationFrame(tick)
    return true
  }, [phone])

  // a gift waiting: he comes with it shortly after the page settles (once per gift set in a visit)
  useEffect(() => {
    if (!key) return
    let live = true
    const flown = session.get(FLOWN_KEY) === key || !ambient
    const timer = setTimeout(
      async () => {
        if (!live) return
        if (flown) return setDock(true)
        session.set(ENTRY_KEY, '1')
        session.set(FLOWN_KEY, key)
        const ok = await fly()
        if (live && !ok) setDock(true)
      },
      flown ? 600 : 2000,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [key, fly, ambient])

  // no gift: he flies by when a visit starts, then once an hour (checked every minute)
  useEffect(() => {
    if (!ambient || key || guest) return
    const due = () => document.visibilityState === 'visible' && !flying.current && Date.now() - lastFlight() >= EVERY_MS
    const entry = session.get(ENTRY_KEY) !== '1'
    const first = setTimeout(() => {
      if (entry && !flying.current) {
        session.set(ENTRY_KEY, '1')
        fly(false)
      } else if (due()) fly(false)
    }, 2500)
    const every = setInterval(() => due() && fly(false), 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(every)
    }
  }, [ambient, key, guest, fly])

  // switched off in Sozlamalar mid-flight: he goes at once
  useEffect(() => {
    if (ambient) return
    cancelWait.current?.()
    if (!sky.current) return
    sky.current.stop()
    setDock(true) // a gift he was carrying waits in the corner
  }, [ambient])

  // the music switch in Sozlamalar works mid-flight too
  const { muted } = useSantaPrefs()
  useEffect(() => {
    if (!sky.current) return
    sky.current.mute(muted)
    setMusic((m) => (m ? (muted ? 'off' : 'on') : m))
  }, [muted])

  // leaving the page: take the canvas and the music away
  useEffect(
    () => () => {
      cancelWait.current?.()
      sky.current?.stop()
    },
    [],
  )

  // the gift was taken (here or elsewhere): the 3D box and the dock go too
  useEffect(() => {
    if (key || open) return
    setDock(false)
    setHint(false)
    sky.current?.stop()
  }, [key, open])

  useEffect(() => {
    if (!hint) return
    const id = setTimeout(() => setHint(false), 7000)
    return () => clearTimeout(id)
  }, [hint])

  const hide = () => {
    session.set(HIDE_KEY, '1')
    setHidden(true)
    sky.current?.stop()
  }

  const toggleMute = () => {
    const off = music === 'on'
    setSantaMuted(off)
    setMusic(off ? 'off' : 'on')
    sky.current?.mute(off)
  }

  const label = t('sn.giftAria', { coins: total })
  const kindOf = waiting.some((g) => g.kind === 'ny') ? 'ny' : 'friday'
  const size = phone ? 62 : 76

  return (
    <>
      {music && (
        <button type="button" className={`sg-music ${music}`} onClick={toggleMute} aria-label={music === 'on' ? t('sn.mute') : t('sn.unmute')} title={music === 'on' ? t('sn.mute') : t('sn.unmute')}>
          {music === 'on' ? <SpeakerHigh size={18} weight="fill" /> : <SpeakerSlash size={18} weight="fill" />}
          <span className="sg-eq" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
      )}

      {/* the 3D box: a real button over it, so it opens on any page and from the keyboard */}
      {hit && waiting.length > 0 && !open && (
        <button
          type="button"
          className="sg-hit"
          style={{ left: hit.x - hit.r, top: hit.y - hit.r, width: hit.r * 2, height: hit.r * 2 }}
          onClick={() => {
            sky.current?.pop()
            openGift()
          }}
          aria-label={label}
          title={label}
        >
          <span className="sg-hit-tag">
            +{total} <CoinIcon size={13} />
          </span>
        </button>
      )}

      {hint && hit && !open && (
        <div className="sg-hint" role="status" style={{ left: clamp(hit.x, 130, window.innerWidth - 130), top: Math.max(12, hit.y - hit.r - 64) }}>
          {t('sn.bubble')}
        </div>
      )}

      {dock && !hit && waiting.length > 0 && !open && (
        <div className={`sg-dock ${phone ? 'phone' : ''}`}>
          <div className="sg-slot land" style={{ '--sz': `${size}px` }}>
            <button type="button" className={`sg-gift ${kindOf}`} onClick={openGift} aria-label={label} title={label}>
              <span className="sg-halo" />
              <span className="sg-rays" />
              <GiftBox kind={kindOf} size={size} />
              <span className="sg-tag">
                +{total} <CoinIcon size={14} />
              </span>
              <span className="sg-ring" />
            </button>
            <button type="button" className="sg-hide" onClick={hide} aria-label={t('sn.hide')} title={t('sn.hide')}>
              <X size={11} weight="bold" />
            </button>
          </div>
        </div>
      )}

      {open && (
        <Suspense fallback={null}>
          <GiftOpen
            gifts={open}
            guest={guest}
            onSignup={onSignup}
            onClose={(taken) => {
              setOpen(null)
              sky.current?.stop()
              if (!taken) setDock(true) // closed unopened: the box waits in the corner
            }}
            onClaimed={(r) => onClaimed?.(r)}
          />
        </Suspense>
      )}
    </>
  )
}
