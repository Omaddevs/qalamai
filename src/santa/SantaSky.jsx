// Qorbobo over the site: when a gift is waiting (Juma sovğasi on a Friday, Yangi yil sovğasi once the
// admin has switched it on) the 3D sleigh (qorbobo3d.js, three.js) flies across the screen with the
// music (public/santa/qorbobo.mp3, quiet), throws down one 3D gift box with
// everything that is waiting in it, and leaves. Tapping the box opens the gift dialog (GiftOpen.jsx).
//
// - Music: autoplay is tried; when the browser blocks sound (no tap on the page yet) he comes anyway
//   and a lime «Musiqani yoqiş» pill asks for a tap; any tap starts the song. The button mutes (remembered).
// - Pace: his own (0.7–1× the bundle's speed) over the on-screen stretch of his loop, about two
//   rounds of the song (it loops and fades out as he leaves).
// - Once per gift set in a visit; later in the same visit (or with no WebGL, or reduced motion, or
//   flights switched off in Sozlamalar) the box simply waits in the corner (the DOM dock below).
// - With no gift (ambient) he still flies by: every time the page is loaded, then every 20 minutes.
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
const VOLUME = 0.65
const HIDE_KEY = 'qalam.santa.hide'
const LAST_KEY = 'qalam.santa.last'
const EVERY_MS = 20 * 60_000
/** When in his flight he may throw the box (inst.drop() also checks he is on screen). */
const DROP_FROM = 0.12
const DROP_TO = 0.8

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
/**
 * The 3D flight is 1.3 MB (gzip) of three.js parsed on the main thread, then a WebGL scene every frame.
 * On a weak phone or a slow link that froze the page right when it had just opened (taps did nothing
 * for seconds) and spent the visitor's mobile data, so there the gift simply waits in its corner.
 */
export const lightDevice = () => {
  try {
    const c = navigator.connection
    if (c?.saveData || /(^|-)2g|3g/.test(c?.effectiveType || '')) return true
    if (navigator.deviceMemory && navigator.deviceMemory <= 2) return true
    if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) return true
  } catch {
    /* unknown: assume it can */
  }
  return false
}
/** Runs `fn` once the browser is idle (the page's own work comes first), at the latest after `max` ms. */
const whenIdle = (fn, max = 4000) => {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout: max })
    return () => window.cancelIdleCallback?.(id)
  }
  const id = setTimeout(fn, 300)
  return () => clearTimeout(id)
}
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
/** He has come once since this page was loaded (a refresh brings him again; moving inside the app does not). */
let cameThisLoad = false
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
 * ambient: fly at all (the user's switch); without a gift he flies on every load and every 20 minutes
 */
export default function SantaSky({ gifts = [], guest = false, phone = false, ambient = true, onClaimed, onSignup }) {
  const [hidden, setHidden] = useState(() => session.get(HIDE_KEY) === '1')
  const [dock, setDock] = useState(false) // the DOM box in the corner
  const [hit, setHit] = useState(null) // { x, y, r } of the 3D box resting on screen
  const [open, setOpen] = useState(null) // the gifts being opened (own copy: they leave `gifts` when taken)
  const [music, setMusic] = useState(null) // 'on' | 'off' | 'tap' (blocked: waiting for a tap) while he flies
  const [hint, setHint] = useState(false)
  const sky = useRef(null) // { stop, pop, mute }
  const flying = useRef(false)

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
    if (reducedMotion() || lightDevice() || flying.current) return false
    flying.current = true
    // let the page finish its own work first: parsing three.js blocks the main thread
    await new Promise((res) => whenIdle(res))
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
    // Try at once; if it is blocked he still comes straight away, and a lime «Musiqani yoqiş» pill
    // shows: that or any tap on the page starts the song mid-flight (play() inside the tap — iOS).
    const gestures = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
    let playing = false
    if (a && !isMuted()) {
      try {
        a.volume = 0
        await a.play()
        playing = true
      } catch {
        /* blocked until the first tap */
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
      inst = Q.start({ dpr: Math.min(window.devicePixelRatio || 1, phone ? 1.75 : 1.25), gifts: false, keep: 1e9, maxGifts: 3, zIndex: 66, size: phone ? 1.05 : 1, sparkles: phone ? 0.8 : 1, startAt: 0 })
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
    const tS = performance.now()
    const { f0, f1 } = onScreenStretch(inst)
    const stretchMs = performance.now() - tS
    // his own pace, about two rounds of the song; never hurried
    const span = (f1 - f0) * inst.len()
    const speed = clamp(span / (2 * d * inst.base()), 0.7, 1)
    const dur = span / (speed * inst.base())
    inst.options.speed = speed
    inst._t.seek(f0)
    if (import.meta.env.DEV) window.__santaFlight = { f0, f1, speed, dur, d, stretchMs, inst }

    // smooth first: when frames come slowly (a weak GPU, a big screen) draw fewer pixels
    let lastFrame = 0
    let slow = 0
    const ease = (now) => {
      const dt = lastFrame ? now - lastFrame : 16
      lastFrame = now
      slow = dt > 24 && dt < 250 ? slow + 1 : Math.max(0, slow - 0.5)
      const dpr = inst.options.dpr || 1
      if (slow > 20 && dpr > 0.75 && inst.fit) {
        inst.options.dpr = Math.max(0.75, dpr - 0.25)
        inst.fit()
        slow = 0
      }
    }

    let raf = 0
    let live = true
    const t0 = performance.now()
    let dropped = !withGift // an ambient flight throws nothing
    let ended = false
    let pauseAt = 0
    const elapsed = () => (performance.now() - t0) / 1000
    if (playing) setMusic('on')
    else if (a) setMusic(isMuted() ? 'off' : 'tap')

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
    // (the pill handles its own click: it must not start the song and then mute it at once)
    const onGesture = (e) => e.target?.closest?.('.sg-music') || startMusic()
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

    function tick(now) {
      raf = 0
      if (!live) return
      if (!ended) ease(now)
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
    const flown = cameThisLoad || !ambient
    const timer = setTimeout(
      async () => {
        if (!live) return
        if (flown) return setDock(true)
        cameThisLoad = true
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

  // no gift: he flies by every time the page is loaded, then every 20 minutes (checked every minute)
  useEffect(() => {
    if (!ambient || key || guest) return
    const due = () => document.visibilityState === 'visible' && !flying.current && Date.now() - lastFlight() >= EVERY_MS
    const first = setTimeout(() => {
      if (!cameThisLoad && !flying.current) {
        cameThisLoad = true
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
    if (ambient || !sky.current) return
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
    () => () => sky.current?.stop(),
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
          {music === 'off' ? <SpeakerSlash size={18} weight="fill" /> : <SpeakerHigh size={18} weight="fill" />}
          {music === 'tap' && <b>{t('sn.unmute')}</b>}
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
