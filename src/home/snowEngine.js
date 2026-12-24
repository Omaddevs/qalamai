// Winter snow for the home screen: one <canvas> over a host element.
//
//  • flakes fall in depth: far ones small, faint and slow, near ones bigger; some near ones are real
//    six-armed crystals that turn and tumble, and a few big blurred ones drift right past the "lens";
//    the wind breathes and gusts, and the mouse pushes the snow aside as it moves through it;
//  • snow settles on the top edges of the given surfaces (the composer, the hero's floor, the rail's
//    «Yaratiş» button…) and slides into soft drifts with glinting crystals; the piles live as long as
//    the page, so leaving a tab and coming back keeps the snow;
//  • with `play`, the snow can be rolled into balls and the balls stacked into snowmen
//    (two balls: face, scarf and a knitted hat; three: top hat, buttons and waving stick arms).
//
// Everything that repeats is drawn once into small sprite canvases, so a frame is just drawImage calls.

const TAU = Math.PI * 2
const BIN = 3 // px of edge per pile column
const GRAVITY = 1600 // px/s²
const BALL_MAX = 46
const BREAK_V = 620 // a ball that lands faster than this (dropped from ~120 px) bursts
const HINT_KEY = 'qalamai.snow.played'
const LIME = '#c6f432'

/** Piles by surface key: they outlive the canvas, so the snow stays while the page does. */
const PILES = new Map()

// ───────────────────────── sprites ─────────────────────────
const SPRITES = new Map()
function sprite(key, size, paint) {
  let c = SPRITES.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = c.height = size
  paint(c.getContext('2d'), size)
  SPRITES.set(key, c)
  return c
}

const rgb = (dk) => (dk ? '255,255,255' : '128,152,186')

/** A soft round flake: bright core, feathered rim. */
const dotSprite = (dk) =>
  sprite(`dot${dk}`, 64, (g, s) => {
    const c = rgb(dk)
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    gr.addColorStop(0, `rgba(${c},1)`)
    gr.addColorStop(0.32, `rgba(${c},0.92)`)
    gr.addColorStop(0.62, `rgba(${c},0.32)`)
    gr.addColorStop(1, `rgba(${c},0)`)
    g.fillStyle = gr
    g.fillRect(0, 0, s, s)
  })

/** An out-of-focus flake right in front of the "camera". */
const bokehSprite = (dk) =>
  sprite(`bokeh${dk}`, 128, (g, s) => {
    const c = rgb(dk)
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    gr.addColorStop(0, `rgba(${c},0.7)`)
    gr.addColorStop(0.55, `rgba(${c},0.55)`)
    gr.addColorStop(0.8, `rgba(${c},0.22)`)
    gr.addColorStop(1, `rgba(${c},0)`)
    g.fillStyle = gr
    g.fillRect(0, 0, s, s)
  })

/** Six-armed dendrite crystals, a few different ones. */
const CRYSTALS = 5
const crystalSprite = (dk, v) =>
  sprite(`cr${dk}${v}`, 112, (g, s) => {
    let seed = 9301 + v * 4973
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const L = s * 0.4
    const branches = [0.3, 0.52, 0.72].map((p) => ({ p: p + (rnd() - 0.5) * 0.08, len: (0.18 + rnd() * 0.22) * L * (1.1 - p * 0.5) }))
    const tip = rnd() > 0.5
    const plate = 0.08 + rnd() * 0.1
    const draw = (lw, color) => {
      g.strokeStyle = color
      g.lineWidth = lw
      g.lineCap = 'round'
      g.lineJoin = 'round'
      for (let k = 0; k < 6; k++) {
        g.save()
        g.translate(s / 2, s / 2)
        g.rotate((k * TAU) / 6)
        g.beginPath()
        g.moveTo(0, 0)
        g.lineTo(0, -L)
        for (const b of branches) {
          const y = -b.p * L
          for (const d of [-1, 1]) {
            g.moveTo(0, y)
            g.lineTo(d * b.len * 0.87, y - b.len * 0.5)
          }
        }
        if (tip) {
          g.moveTo(0, -L * 0.9)
          g.lineTo(-L * 0.07, -L * 0.98)
          g.moveTo(0, -L * 0.9)
          g.lineTo(L * 0.07, -L * 0.98)
        }
        g.stroke()
        g.restore()
      }
      // the hexagonal plate in the middle
      g.beginPath()
      for (let k = 0; k < 6; k++) {
        const a = (k * TAU) / 6
        const x = s / 2 + Math.sin(a) * L * plate * 1.6
        const y = s / 2 - Math.cos(a) * L * plate * 1.6
        k ? g.lineTo(x, y) : g.moveTo(x, y)
      }
      g.closePath()
      g.stroke()
    }
    if (dk) {
      draw(s * 0.075, 'rgba(210,228,255,0.22)') // glow
      draw(s * 0.032, 'rgba(255,255,255,0.98)')
    } else {
      draw(s * 0.06, 'rgba(120,146,184,0.5)')
      draw(s * 0.028, 'rgba(236,243,252,1)')
    }
  })

/** Snow grain that turns with a rolling ball. */
const grainSprite = () =>
  sprite('grain', 128, (g, s) => {
    let seed = 77
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < 260; i++) {
      const x = rnd() * s
      const y = rnd() * s
      const r = 0.6 + rnd() * 2.4
      g.fillStyle = rnd() > 0.45 ? `rgba(150,172,204,${0.18 + rnd() * 0.3})` : `rgba(255,255,255,${0.5 + rnd() * 0.5})`
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
    }
    // a few soft lumps
    for (let i = 0; i < 14; i++) {
      const x = rnd() * s
      const y = rnd() * s
      const r = 6 + rnd() * 10
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r)
      gr.addColorStop(0, 'rgba(255,255,255,0.55)')
      gr.addColorStop(0.7, 'rgba(255,255,255,0.1)')
      gr.addColorStop(1, 'rgba(160,180,210,0.22)')
      g.fillStyle = gr
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
    }
  })

const easeOutBack = (x) => {
  const c = 1.9
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

/**
 * Starts the snow; returns stop().
 *  host       — the element the canvas covers (it listens to this one for the mouse and for play)
 *  canvas     — the canvas
 *  surfaces   — (hostRect) => [{ key, x, y, w, h, rad, max, ground?, start? }] in host coordinates
 *  isDark     — () => boolean
 *  play       — snowballs and snowmen
 *  density    — flakes per 1000 px² (roughly), scale — flake size factor
 *  follow     — measure the surfaces every frame (they move with the page scroll)
 *  t          — i18n lookup, for the hint and the cheer
 */
export function startSnow({ host, canvas: cv, surfaces: getSurfaces, isDark, play = false, density = 1, scale = 1, maxFlakes = 170, follow = false, t }) {
  const ctx = cv.getContext('2d')
  if (!ctx) return () => {}
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  let W = 0
  let H = 0
  let dpr = 1
  let raf = 0
  let last = performance.now()
  let visible = true
  let flakes = []
  const bits = [] // bursts: sparkles and powder
  let surfs = []
  const balls = []
  if (import.meta.env?.DEV && play) window.__snowDbg = { balls, bits }
  let held = null
  let nextId = 1
  let cheer = null
  const born = new Map() // snowman key → when it was finished
  let played = !play
  if (play) {
    try {
      played = !!localStorage.getItem(HINT_KEY)
    } catch {
      played = true
    }
  }

  // wind: a slow breath plus gusts that come and go
  let gust = 0
  let gustTo = 0
  // the mouse: flakes are pushed along its path
  const cursor = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0 }

  // ───── geometry ─────
  const measure = () => {
    const hr = host.getBoundingClientRect()
    const list = getSurfaces(hr) || []
    surfs = list.filter(Boolean).map((s) => {
      let p = PILES.get(s.key)
      const n = Math.max(2, Math.ceil(s.w / BIN))
      if (!p || p.n !== n) {
        const old = p
        const a = new Float32Array(n)
        for (let i = 0; i < n; i++) {
          if (old) a[i] = old.a[Math.min(old.n - 1, Math.floor((i / n) * old.n))]
          else {
            const base = (s.start ?? 0.25) * s.max
            const u = i / n
            // soft dunes: a few long waves and a little texture
            a[i] = Math.max(0, base * (1 + 0.32 * Math.sin(u * 9.4 + s.w * 0.01) + 0.22 * Math.sin(u * 23 + 1.7) + 0.08 * Math.sin(i * 0.6)) + Math.random() * 0.4)
          }
        }
        p = { a, n, glints: old?.glints || Array.from({ length: Math.max(2, Math.round(s.w / 34)) }, () => ({ u: Math.random(), ph: Math.random() * TAU, sp: 0.6 + Math.random() * 1.4 })) }
        PILES.set(s.key, p)
      }
      // the height of the edge under each column, for snow that slides down the hills
      const L = s.lift ? Float32Array.from({ length: n }, (_, i) => s.lift(i * BIN + BIN / 2)) : null
      return { ...s, p, L }
    })
    return hr
  }

  const resize = () => {
    const hr = measure()
    dpr = Math.min(2, window.devicePixelRatio || 1)
    W = Math.round(hr.width)
    H = Math.round(hr.height)
    cv.width = Math.max(1, W * dpr)
    cv.height = Math.max(1, H * dpr)
    cv.style.width = `${W}px`
    cv.style.height = `${H}px`
    const want = Math.round(Math.min(maxFlakes, ((W * H) / 6500) * density) * (reduced ? 0.3 : 1))
    if (flakes.length < want) {
      while (flakes.length < want) flakes.push(newFlake(true))
      flakes.sort((a, b) => a.z - b.z) // far ones are drawn first
    } else while (flakes.length > want) flakes.splice(Math.floor(Math.random() * flakes.length), 1)
  }

  function newFlake(anywhere, keep) {
    const z = keep ? keep.z : Math.random()
    const kind = keep ? keep.kind : Math.random() < 0.016 ? 'bokeh' : z > 0.68 && Math.random() < 0.42 ? 'crystal' : 'dot'
    const f = keep || { z, kind }
    f.x = Math.random() * W
    f.y = anywhere ? Math.random() * H : -24 - Math.random() * 80
    f.ph = Math.random() * TAU
    f.phs = 0.5 + Math.random() * 1.3
    f.amp = (4 + Math.random() * 14) * (0.5 + z)
    f.vx = 0
    f.vy2 = 0
    f.rot = Math.random() * TAU
    f.vr = (Math.random() - 0.5) * 1.8
    f.tb = Math.random() * TAU
    f.tbs = 0.7 + Math.random() * 1.8
    f.v = Math.floor(Math.random() * CRYSTALS)
    if (kind === 'bokeh') {
      f.r = (10 + Math.random() * 12) * scale
      f.vy = 75 + Math.random() * 45
      f.a = 0.07 + Math.random() * 0.08
    } else if (kind === 'crystal') {
      f.r = (4.2 + Math.random() * 4.2) * scale
      f.vy = 30 + z * 26 + Math.random() * 8
      f.a = 0.78 + Math.random() * 0.22
    } else {
      f.r = (0.7 + z * z * 2.6) * scale
      f.vy = 13 + z * 42 + Math.random() * 6
      f.a = 0.28 + z * 0.62
    }
    return f
  }

  // ───── piles ─────
  const taper = (s, i) => {
    const x = i * BIN + BIN / 2
    const e = Math.min(x, s.w - x)
    return clamp((e - s.rad * 0.35) / (s.rad * 0.9 || 1), 0, 1)
  }
  const pileAt = (s, x) => {
    const i = Math.floor((x - s.x) / BIN)
    if (i < 0 || i >= s.p.n) return 0
    return s.p.a[i] * taper(s, i)
  }
  // the edge the snow lies on; a surface with lift(x) (the hero's snow hills) rises above its y
  const baseAt = (s, x) => (s.lift ? s.y - s.lift(x) : s.y)
  const inside = (s, x) => x > s.x + s.rad * 0.4 && x < s.x + s.w - s.rad * 0.4

  function deposit(s, x, amount) {
    const i = Math.floor((x - s.x) / BIN)
    const a = s.p.a
    for (let k = -2; k <= 2; k++) {
      const j = i + k
      if (j < 0 || j >= s.p.n) continue
      a[j] = Math.min(s.max, a[j] + amount * (k === 0 ? 1 : 0.55 / Math.abs(k)))
    }
  }

  /** Snow slides: no slope steeper than the snow can hold. */
  function settle(s) {
    const a = s.p.a
    const lim = s.ground ? 1.05 : 1.5
    const L = s.L
    if (L && L.length === s.p.n) {
      // on the snow hills it is the whole surface that counts: snow slides off the slopes and
      // fills the hollows between the hills, so it never lies there as a separate sheet
      for (let j = 0; j < s.p.n - 1; j++) {
        const d = a[j] + L[j] - (a[j + 1] + L[j + 1])
        if (d > lim) {
          const m = Math.min(a[j], (d - lim) * 0.3)
          a[j] -= m
          a[j + 1] += m
        } else if (d < -lim) {
          const m = Math.min(a[j + 1], (-d - lim) * 0.3)
          a[j] += m
          a[j + 1] -= m
        }
      }
      // and its top stays soft
      for (let j = 1; j < s.p.n - 1; j++) {
        const avg = (a[j - 1] + L[j - 1] + a[j + 1] + L[j + 1]) / 2 - L[j]
        a[j] += (Math.max(0, avg) - a[j]) * 0.04
      }
      return
    }
    for (let j = 0; j < s.p.n - 1; j++) {
      const d = a[j] - a[j + 1]
      if (d > lim) {
        const m = (d - lim) * 0.22
        a[j] -= m
        a[j + 1] += m
      } else if (d < -lim) {
        const m = (-d - lim) * 0.22
        a[j] += m
        a[j + 1] -= m
      }
    }
  }

  function scoop(s, x, r) {
    let got = 0
    const a = s.p.a
    const from = Math.floor((x - r * 0.7 - s.x) / BIN)
    const to = Math.floor((x + r * 0.7 - s.x) / BIN)
    for (let j = Math.max(0, from); j <= Math.min(s.p.n - 1, to); j++) {
      const take = Math.min(a[j] * (s.ground ? 0.5 : 1), s.ground ? 0.5 : 0.9) // the floor keeps a bed of snow
      a[j] -= take
      got += take * taper(s, j)
    }
    return got
  }

  /** The surface a ball of radius r at (x, y) would roll on, and the ball's centre y there. */
  function rollOn(x, y, r) {
    let best = null
    for (const s of surfs) {
      if (!inside(s, x)) continue
      const sy = baseAt(s, x) - pileAt(s, x) * 0.6 - r + 2
      if (y < sy - 10) continue
      if (!s.ground && y > s.y + (s.h || 0)) continue
      if (!best || sy < best.y) best = { s, y: sy }
    }
    return best
  }

  // ───── balls ─────
  function supportOf(ball) {
    let best = H - 3 - ball.r
    for (const s of surfs) if (s.ground && s.lift && ball.x > s.x && ball.x < s.x + s.w) best = Math.min(best, baseAt(s, ball.x) - 1 - ball.r)
    let on = null
    for (const s of surfs) {
      if (!inside(s, ball.x) || ball.y > baseAt(s, ball.x) + 4) continue
      const y = baseAt(s, ball.x) - pileAt(s, ball.x) * 0.6 - ball.r + 2
      if (y < best) {
        best = y
        on = s.key
      }
    }
    for (const b of balls) {
      if (b === ball || b.y <= ball.y || b.held) continue
      if (Math.abs(b.x - ball.x) > b.r * 0.62) continue
      const y = b.y - (b.r + ball.r) * 0.8
      if (y < best && ball.y <= b.y - b.r * 0.3) {
        best = y
        on = b
      }
    }
    return { y: best, on }
  }

  function hitBall(x, y) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]
      if ((b.x - x) ** 2 + (b.y - y) ** 2 <= (b.r + 6) ** 2) return b
    }
    return null
  }
  const hitPile = (x, y) => {
    for (const s of surfs) {
      if (!inside(s, x)) continue
      const h = pileAt(s, x)
      const b = baseAt(s, x)
      if (h > 1.2 && y > b - h - 12 && y < b + 8) return s
    }
    return null
  }

  function powder(x, y, n, up = 90) {
    for (let i = 0; i < n; i++) {
      bits.push({ x: x + (Math.random() - 0.5) * 10, y, vx: (Math.random() - 0.5) * 120, vy: -up * (0.4 + Math.random()), r: 0.8 + Math.random() * 1.8, a: 0.9, life: 0.6 + Math.random() * 0.6, star: false })
    }
  }

  function breakBall(b) {
    balls.splice(balls.indexOf(b), 1)
    const s = surfs.find((q) => inside(q, b.x) && Math.abs(baseAt(q, b.x) - pileAt(q, b.x) * 0.6 - (b.y + b.r)) < b.r + 14)
    if (s) {
      const amount = (b.r * b.r) / 60
      for (let k = -6; k <= 6; k++) deposit(s, b.x + k * BIN * 2, amount / 6)
    }
    // a soft cloud where it burst
    bits.push({ x: b.x, y: b.y + b.r * 0.3, vx: 0, vy: 0, r: b.r * 0.8, a: 1, life: 0.55, puff: true })
    bits.push({ x: b.x, y: b.y + b.r * 0.7, vx: 0, vy: 0, r: b.r * 0.5, a: 1, life: 0.45, puff: true })
    // lumps that fly out and fall back onto the snow
    const lumps = 8 + Math.round(b.r / 3)
    for (let i = 0; i < lumps; i++) {
      const a = -Math.PI * (0.08 + 0.84 * Math.random())
      const sp = 120 + Math.random() * (160 + b.r * 5)
      bits.push({ x: b.x + Math.cos(a) * b.r * 0.5, y: b.y + Math.sin(a) * b.r * 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 2.5 + Math.random() * Math.min(7, b.r * 0.2), a: 1, life: 1.6 + Math.random() * 0.6, chunk: true, rot: Math.random() * TAU })
    }
    // fine powder
    const n = 20 + Math.round(b.r)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU
      const sp = 60 + Math.random() * (140 + b.r * 4)
      bits.push({ x: b.x + Math.cos(a) * b.r * 0.6, y: b.y + Math.sin(a) * b.r * 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, r: 1 + Math.random() * 2.2, a: 1, life: 0.7 + Math.random() * 0.6, star: false })
    }
  }

  /** Snowmen: chains of resting balls, each smaller than the one under it (top first). */
  function snowmen() {
    const out = []
    for (const b of balls) {
      if (!b.on || typeof b.on !== 'object' || b.held || b.vy) continue
      if (balls.some((c) => c.on === b)) continue
      const chain = [b]
      let cur = b
      while (cur.on && typeof cur.on === 'object' && chain.length < 3) {
        if (cur.on.r < cur.r * 0.95) break
        chain.push(cur.on)
        cur = cur.on
      }
      if (chain.length >= 2) out.push(chain)
    }
    return out
  }

  // ───── input ─────
  const local = (e) => {
    const hr = host.getBoundingClientRect()
    return { x: e.clientX - hr.left, y: e.clientY - hr.top }
  }

  const markPlayed = () => {
    if (played) return
    played = true
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      /* private mode */
    }
  }

  const grab = (p) => {
    const b = hitBall(p.x, p.y)
    if (b) {
      b.held = true
      b.vy = 0
      b.on = null
      balls.splice(balls.indexOf(b), 1)
      balls.push(b)
      held = { ball: b, dx: b.x - p.x, dy: b.y - p.y, lastX: p.x }
      return true
    }
    const s = hitPile(p.x, p.y)
    if (s) {
      const ball = { id: nextId++, x: p.x, y: baseAt(s, p.x) - pileAt(s, p.x) * 0.6 - 4, r: 4, rot: 0, vy: 0, held: true, on: null, sq: 0 }
      scoop(s, p.x, 6)
      powder(p.x, baseAt(s, p.x) - pileAt(s, p.x), 6, 60)
      balls.push(ball)
      held = { ball, dx: 0, dy: 0, lastX: p.x }
      if (balls.length > 9) balls.splice(balls.findIndex((q) => !q.held), 1)
      markPlayed()
      return true
    }
    return false
  }

  const move = (p) => {
    const b = held.ball
    const nx = p.x + held.dx
    const dx = nx - held.lastX
    held.lastX = nx
    b.x = clamp(nx, b.r, W - b.r)
    const want = p.y + held.dy
    const on = rollOn(b.x, want, b.r)
    if (on) {
      // on the snow: the ball rolls and grows, taking the snow it passes over
      b.y = on.y
      const got = scoop(on.s, b.x, b.r)
      if (got && b.r < BALL_MAX) b.r = Math.min(BALL_MAX, Math.sqrt(b.r * b.r + got * 7))
      b.rot += dx / Math.max(4, b.r)
      if (Math.abs(dx) > 2 && Math.random() < 0.5) powder(b.x - Math.sign(dx) * b.r * 0.8, baseAt(on.s, b.x) - pileAt(on.s, b.x), 1, 40)
    } else {
      b.y = clamp(want, b.r, H - b.r)
      b.rot += dx / Math.max(8, b.r * 2)
    }
  }

  const release = () => {
    if (!held) return
    held.ball.held = false
    held.ball.vy = 1
    held = null
    host.classList.remove('snow-grabbing')
  }

  const onDown = (e) => {
    if (e.button > 0 || held) return
    if (e.target.closest?.('button, input, textarea, a, select, [role=menu], .popover')) return
    const p = local(e)
    if (!grab(p)) return
    e.preventDefault()
    e.stopPropagation()
    host.classList.add('snow-grabbing')
    try {
      host.setPointerCapture?.(e.pointerId)
    } catch {
      /* the pointer is gone already */
    }
  }
  const onMove = (e) => {
    const p = local(e)
    const now = performance.now()
    const dtm = Math.max(8, now - cursor.t) / 1000
    if (cursor.t && now - cursor.t < 200) {
      cursor.vx = cursor.vx * 0.5 + ((p.x - cursor.x) / dtm) * 0.5
      cursor.vy = cursor.vy * 0.5 + ((p.y - cursor.y) / dtm) * 0.5
    } else {
      cursor.vx = 0
      cursor.vy = 0
    }
    cursor.x = p.x
    cursor.y = p.y
    cursor.t = now
    if (!play) return
    if (held) {
      e.preventDefault()
      move(p)
      return
    }
    if (e.pointerType === 'mouse') host.classList.toggle('snow-grab', !!(hitBall(p.x, p.y) || hitPile(p.x, p.y)))
  }
  const onLeave = () => {
    cursor.t = 0
  }
  const onUp = () => release()
  const onDbl = (e) => {
    const p = local(e)
    const b = hitBall(p.x, p.y)
    if (!b) return
    e.preventDefault()
    breakBall(b)
  }
  const onTouch = (e) => {
    const tt = e.touches[0]
    if (!tt) return
    const hr = host.getBoundingClientRect()
    const x = tt.clientX - hr.left
    const y = tt.clientY - hr.top
    if (held || hitBall(x, y) || hitPile(x, y)) e.preventDefault()
  }
  const onTouchMove = (e) => held && e.preventDefault()

  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerleave', onLeave)
  if (play) {
    host.addEventListener('pointerdown', onDown, true)
    host.addEventListener('pointerup', onUp)
    host.addEventListener('pointercancel', onUp)
    host.addEventListener('dblclick', onDbl)
    host.addEventListener('touchstart', onTouch, { passive: false })
    host.addEventListener('touchmove', onTouchMove, { passive: false })
  }

  // ───── simulation ─────
  let frameNo = 0
  function step(dt, now) {
    if (follow || frameNo++ % 2 === 0) measure() // the layout moves rarely; every other frame is plenty
    const s1 = now / 1000
    if (Math.random() < dt * 0.05) gustTo = (Math.random() - 0.35) * 46
    gustTo *= Math.exp(-dt * 0.35)
    gust += (gustTo - gust) * Math.min(1, dt * 0.9)
    const wind = Math.sin(s1 * 0.19) * 9 + Math.sin(s1 * 0.53 + 1.3) * 4 + gust
    const mouseOn = !reduced && cursor.t && now - cursor.t < 260
    const R = 110

    for (const f of flakes) {
      f.ph += dt * f.phs
      f.vx *= Math.exp(-dt * 1.8)
      f.vy2 *= Math.exp(-dt * 2.2)
      if (mouseOn) {
        const dx = f.x - cursor.x
        const dy = f.y - cursor.y
        const d2 = dx * dx + dy * dy
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1
          const k = (1 - d / R) * (0.4 + f.z)
          f.vx += (cursor.vx * 0.05 + (dx / d) * 40) * k * dt * 6
          f.vy2 += (cursor.vy * 0.04 + (dy / d) * 20) * k * dt * 6
        }
      }
      const depth = f.kind === 'bokeh' ? 1.6 : 0.25 + f.z * 0.9
      f.x += (wind * depth + Math.sin(f.ph) * f.amp + f.vx) * dt
      f.y += (f.vy + Math.cos(f.ph * 1.31) * f.amp * 0.3 + f.vy2) * dt
      if (f.kind === 'crystal') {
        f.rot += f.vr * dt
        f.tb += f.tbs * dt
      }
      if (f.x < -30) f.x = W + 20
      else if (f.x > W + 30) f.x = -20

      if (f.kind !== 'bokeh') {
        // lands on a surface
        let landed = false
        for (const s of surfs) {
          if (!inside(s, f.x)) continue
          const top = baseAt(s, f.x) - pileAt(s, f.x)
          if (f.y >= top - 1 && (s.ground || f.y <= s.y + 6)) {
            deposit(s, f.x, f.r * (f.kind === 'crystal' ? 0.09 : 0.16))
            landed = true
            break
          }
        }
        if (!landed) {
          for (const b of balls) {
            if ((b.x - f.x) ** 2 + (b.y - f.y) ** 2 < b.r * b.r) {
              landed = true
              break
            }
          }
        }
        if (landed) {
          newFlake(false, f)
          continue
        }
      }
      if (f.y > H + 30) newFlake(false, f)
    }

    for (let i = bits.length - 1; i >= 0; i--) {
      const p = bits[i]
      p.life -= dt
      if (p.life <= 0) {
        bits.splice(i, 1)
        continue
      }
      if (p.puff) {
        p.r += dt * 90
        continue
      }
      if (p.chunk) {
        // a lump falls properly and lands back in the snow
        p.vy += GRAVITY * 0.9 * dt
        p.vx *= Math.exp(-dt * 0.6)
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.vx * dt * 0.05
        if (p.vy > 0) {
          for (const s of surfs) {
            if (!inside(s, p.x)) continue
            const top = baseAt(s, p.x) - pileAt(s, p.x)
            if (p.y + p.r * 0.5 >= top && (s.ground || p.y <= s.y + 6)) {
              deposit(s, p.x, p.r * 0.35)
              powder(p.x, top, 2, 40)
              bits.splice(i, 1)
              break
            }
          }
        }
        if (p.y > H + 20) bits.splice(i, 1)
        continue
      }
      if (!p.star) {
        p.vy += GRAVITY * 0.4 * dt
        p.vx *= Math.exp(-dt * 2)
      } else {
        p.vy += 30 * dt
        p.vx *= Math.exp(-dt * 1.2)
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
    }

    for (const s of surfs) {
      settle(s)
      // a little loose snow drifts down the slopes on its own
      const a = s.p.a
      const j = 1 + Math.floor(Math.random() * (s.p.n - 2))
      a[j] += ((a[j - 1] + a[j] + a[j + 1]) / 3 - a[j]) * 0.35
    }

    if (!play) return
    const order = [...balls].sort((a, b) => b.y - a.y)
    for (const b of order) {
      b.sq *= Math.exp(-dt * 9)
      if (b.held) continue
      const s = supportOf(b)
      if (b.y < s.y - 0.5) {
        b.vy = (b.vy || 0) + GRAVITY * dt
        b.y = Math.min(s.y, b.y + b.vy * dt)
        b.on = null
        if (b.y >= s.y) {
          if (b.vy > BREAK_V && b.r > 5) {
            // dropped from high up: it bursts where it lands
            b.y = s.y
            breakBall(b)
            continue
          }
          if (b.vy > 260) {
            b.sq = Math.min(0.16, b.vy / 4000) // a soft landing squash
            powder(b.x, b.y + b.r, Math.min(10, Math.round(b.vy / 120)), 70)
          }
          b.y = s.y
          b.vy = 0
          b.on = s.on
        }
      } else {
        b.y = s.y
        b.vy = 0
        b.on = s.on
        if (s.on && typeof s.on === 'object') {
          const dx = b.x - s.on.x
          if (Math.abs(dx) > s.on.r * 0.4) {
            b.x += Math.sign(dx) * 30 * dt
            b.rot += (Math.sign(dx) * 30 * dt) / b.r
          }
        }
      }
    }

    const live = new Set()
    for (const chain of snowmen()) {
      const key = chain.map((b) => b.id).join('-')
      live.add(key)
      if (!born.has(key)) {
        born.set(key, now)
        cheer = { x: chain[0].x, y: chain[0].y - chain[0].r * (chain.length >= 3 ? 2.2 : 1.7) - 22, t: now }
        // a little burst of sparkles around the new snowman
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * TAU
          const sp = 40 + Math.random() * 120
          bits.push({ x: chain[0].x, y: chain[0].y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, r: 1.6 + Math.random() * 2.2, a: 1, life: 0.9 + Math.random() * 0.8, star: true, lime: Math.random() < 0.35 })
        }
      }
    }
    for (const k of born.keys()) if (!live.has(k)) born.delete(k)
  }

  // ───── drawing ─────
  function drawFlake(f, dk) {
    if (f.kind === 'crystal') {
      const img = crystalSprite(dk, f.v)
      const d = f.r * 2.6
      ctx.globalAlpha = f.a
      ctx.save()
      ctx.translate(f.x, f.y)
      ctx.rotate(f.rot)
      ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(f.tb))) // it tumbles as it falls
      ctx.drawImage(img, -d / 2, -d / 2, d, d)
      ctx.restore()
      return
    }
    const img = f.kind === 'bokeh' ? bokehSprite(dk) : dotSprite(dk)
    const d = f.r * (f.kind === 'bokeh' ? 2 : 3)
    ctx.globalAlpha = f.a
    ctx.drawImage(img, f.x - d / 2, f.y - d / 2, d, d)
  }

  function tracePile(s, closed) {
    const n = s.p.n
    let a = 0
    let z = n - 1
    while (a < z && taper(s, a) <= 0) a++
    while (z > a && taper(s, z) <= 0) z--
    if (z <= a) return false
    const off = s.ground ? 2 : 1.5
    const px = (i) => s.x + i * BIN + BIN / 2
    const by = (i) => baseAt(s, px(i)) + off
    const py = (i) => by(i) - s.p.a[i] * taper(s, i)
    ctx.beginPath()
    if (closed) {
      ctx.moveTo(px(a) - BIN, by(a))
      ctx.lineTo(px(a), py(a))
    } else ctx.moveTo(px(a), py(a))
    for (let i = a; i < z; i++) {
      const mx = (px(i) + px(i + 1)) / 2
      const my = (py(i) + py(i + 1)) / 2
      ctx.quadraticCurveTo(px(i), py(i), mx, my)
    }
    ctx.lineTo(px(z), py(z))
    if (closed) {
      ctx.lineTo(px(z) + BIN, by(z))
      // back along the edge it lies on (the snow hills are not flat)
      if (s.lift) for (let i = z; i >= a; i -= 2) ctx.lineTo(px(i), by(i))
      ctx.lineTo(px(a) - BIN, by(a))
      ctx.closePath()
    }
    return true
  }

  function drawPile(s, dk, now) {
    ctx.save()
    if (!tracePile(s, true)) {
      ctx.restore()
      return
    }
    const g = ctx.createLinearGradient(0, s.y - s.max, 0, s.y + 2)
    if (s.lift) {
      // on the snow hills: the same white as their crests, no shadow, so it reads as one snow
      const lg = ctx.createLinearGradient(0, s.y - 110, 0, s.y)
      lg.addColorStop(0, '#ffffff')
      lg.addColorStop(1, dk ? '#e9eff8' : '#f3f7fc')
      ctx.fillStyle = lg
    } else if (dk) {
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.55, '#f2f6fb')
      g.addColorStop(1, '#c9d5e4')
      ctx.shadowColor = 'rgba(205,222,255,0.28)'
      ctx.shadowBlur = 14
    } else {
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.55, '#f5f8fc')
      g.addColorStop(1, '#d3deeb')
      ctx.shadowColor = 'rgba(80,105,145,0.26)'
      ctx.shadowBlur = 8
      ctx.shadowOffsetY = 2
    }
    if (!s.lift) ctx.fillStyle = g
    ctx.fill()
    ctx.restore()

    // the crisp top of the drift
    if (tracePile(s, false)) {
      ctx.lineCap = 'round'
      if (!dk) {
        // on the snow hills a softer line: white on white needs only a hint
        ctx.strokeStyle = s.lift ? 'rgba(130,160,200,0.2)' : 'rgba(112,138,176,0.5)'
        ctx.lineWidth = s.lift ? 1 : 1.8
        ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'
      ctx.lineWidth = 1
      ctx.stroke()
    }

    // a cool shade where the snow meets the edge it lies on
    if (!s.ground) {
      ctx.globalAlpha = dk ? 0.35 : 0.28
      const sh = ctx.createLinearGradient(0, s.y - 3, 0, s.y + 2)
      sh.addColorStop(0, 'rgba(150,175,210,0)')
      sh.addColorStop(1, 'rgba(150,175,210,1)')
      ctx.fillStyle = sh
      ctx.fillRect(s.x + s.rad * 0.4, s.y - 3, s.w - s.rad * 0.8, 4.5)
      ctx.globalAlpha = 1
    }

    // crystals in the drift catch the light
    for (const gl of s.p.glints) {
      const tw = Math.sin((now / 1000) * gl.sp + gl.ph)
      if (tw < 0.55) {
        if (tw < -0.98) gl.u = Math.random() // it moves on while dark
        continue
      }
      const x = s.x + gl.u * s.w
      const h = pileAt(s, x)
      if (h < 2.5) continue
      const a = ((tw - 0.55) / 0.45) ** 2
      const y = baseAt(s, x) + 1.5 - h * (0.55 + 0.35 * ((gl.ph * 7) % 1))
      star(x, y, 1.2 + a * 2.6, a * (dk ? 1 : 0.9), dk ? '#ffffff' : '#ffffff', !dk)
    }
  }

  function star(x, y, r, a, color, outline) {
    ctx.globalAlpha = a
    if (outline) {
      ctx.fillStyle = 'rgba(120,150,195,0.6)'
      ctx.beginPath()
      ctx.arc(x, y, r * 0.55, 0, TAU)
      ctx.fill()
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(x, y - r * 1.6)
    ctx.quadraticCurveTo(x, y, x + r * 1.6, y)
    ctx.quadraticCurveTo(x, y, x, y + r * 1.6)
    ctx.quadraticCurveTo(x, y, x - r * 1.6, y)
    ctx.quadraticCurveTo(x, y, x, y - r * 1.6)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }

  function drawBall(b, dk) {
    const r = b.r
    const sx = 1 + b.sq
    const sy = 1 - b.sq
    const cy = b.y + r * b.sq // squash keeps the bottom on the ground
    // contact shadow on the ground or ledge
    if (!b.held && !b.vy && !(b.on && typeof b.on === 'object')) {
      const sh = ctx.createRadialGradient(b.x, b.y + r * 0.95, 0, b.x, b.y + r * 0.95, r)
      sh.addColorStop(0, dk ? 'rgba(0,0,0,0.5)' : 'rgba(50,70,100,0.25)')
      sh.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = sh
      ctx.save()
      ctx.translate(b.x, b.y + r * 0.95)
      ctx.scale(1, 0.22)
      ctx.beginPath()
      ctx.arc(0, 0, r * 1.05, 0, TAU)
      ctx.restore()
      ctx.fill()
    }
    ctx.save()
    ctx.translate(b.x, cy)
    ctx.scale(sx, sy)
    // body: lit from the upper left, cool shade on the far side
    const g = ctx.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.05, 0, 0, r * 1.02)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.45, '#f6f9fc')
    g.addColorStop(0.8, dk ? '#d5dfeb' : '#dbe4ef')
    g.addColorStop(1, dk ? '#aebdd2' : '#bccadb')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, TAU)
    ctx.fill()
    // grain that turns as the ball rolls
    if (r > 6) {
      ctx.save()
      ctx.clip()
      ctx.rotate(b.rot)
      ctx.globalAlpha = 0.55
      const d = r * 2.4
      ctx.drawImage(grainSprite(), -d / 2, -d / 2, d, d)
      ctx.restore()
    }
    // bounce light on the lower rim
    ctx.globalAlpha = 0.55
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = Math.max(1, r * 0.07)
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.93, Math.PI * 0.18, Math.PI * 0.72)
    ctx.stroke()
    ctx.globalAlpha = 1
    if (b.held) {
      ctx.strokeStyle = 'rgba(198,244,50,0.85)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, 0, r + 1, 0, TAU)
      ctx.stroke()
    }
    ctx.restore()
  }

  /** The shade a ball casts on the one it sits on. */
  function drawContact(top, under) {
    const y = top.y + top.r * 0.82
    const g = ctx.createRadialGradient(top.x, y, 0, top.x, y, top.r * 0.9)
    g.addColorStop(0, 'rgba(90,112,145,0.42)')
    g.addColorStop(1, 'rgba(90,112,145,0)')
    ctx.save()
    ctx.beginPath()
    ctx.arc(under.x, under.y, under.r, 0, TAU)
    ctx.clip()
    ctx.fillStyle = g
    ctx.translate(top.x, y)
    ctx.scale(1, 0.4)
    ctx.translate(-top.x, -y)
    ctx.beginPath()
    ctx.arc(top.x, y, top.r * 0.95, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  function coal(x, y, r) {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r)
    g.addColorStop(0, '#4a4d55')
    g.addColorStop(0.6, '#1b1c20')
    g.addColorStop(1, '#0a0a0c')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
  }

  function dressSnowman(chain, now) {
    const top = chain[0]
    const mid = chain[1]
    const full = chain.length >= 3
    const r = top.r
    const age = (now - (born.get(chain.map((b) => b.id).join('-')) ?? now)) / 1000
    const pop = (delay) => easeOutBack(clamp((age - delay) / 0.45, 0, 1))
    const x = top.x
    const y = top.y

    // stick arms (behind the body would be hidden, so they come out of its sides)
    if (full) {
      const k = pop(0.35)
      if (k > 0) {
        for (const s of [-1, 1]) {
          const wave = s === 1 ? Math.sin(now / 160) * 0.32 * Math.max(0, 1 - age / 2.6) + Math.sin(now / 1100) * 0.04 : Math.sin(now / 1300 + 1) * 0.04
          twigArm(mid.x + s * mid.r * 0.82, mid.y - mid.r * 0.28, s, mid.r * 1.05 * k, -0.62 + wave, mid.r)
        }
      }
    }

    // coal buttons
    {
      const k = pop(0.2)
      const body = mid
      for (let i = 0; i < 3; i++) {
        const by = body.y - body.r * 0.42 + i * body.r * 0.36
        const bx = body.x + Math.sin(i * 0.6) * body.r * 0.03
        if (k > 0) coal(bx, by, Math.max(1.1, body.r * 0.075) * k)
      }
    }

    // face
    {
      const k = pop(0)
      const blink = (now % 4200) < 130 ? 0.15 : 1
      for (const s of [-1, 1]) {
        const ex = x + s * r * 0.3
        const ey = y - r * 0.2
        ctx.save()
        ctx.translate(ex, ey)
        ctx.scale(k, k * blink)
        coal(0, 0, Math.max(1.4, r * 0.1))
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.beginPath()
        ctx.arc(-r * 0.03, -r * 0.035, Math.max(0.5, r * 0.03), 0, TAU)
        ctx.fill()
        ctx.restore()
      }
      // rosy cheeks
      for (const s of [-1, 1]) {
        const cx = x + s * r * 0.5
        const cy = y + r * 0.12
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.16)
        g.addColorStop(0, `rgba(255,128,140,${0.4 * k})`)
        g.addColorStop(1, 'rgba(255,128,140,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(cx, cy, r * 0.16, 0, TAU)
        ctx.fill()
      }
      // a smile of little coals
      for (let i = -2; i <= 2; i++) {
        coal(x + i * r * 0.15, y + r * 0.34 + (4 - i * i) * r * 0.032, Math.max(0.7, r * 0.045) * k)
      }
      // carrot
      const ck = pop(0.12)
      if (ck > 0) {
        const L = r * 0.78 * ck
        const bw = r * 0.11
        const nx = x + r * 0.02
        const ny = y + r * 0.04
        const g = ctx.createLinearGradient(nx, ny - bw, nx, ny + bw)
        g.addColorStop(0, '#ffb15c')
        g.addColorStop(0.5, '#f97316')
        g.addColorStop(1, '#c2410c')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(nx, ny - bw)
        ctx.quadraticCurveTo(nx + L * 0.55, ny - bw * 0.55, nx + L, ny + r * 0.1)
        ctx.quadraticCurveTo(nx + L * 0.5, ny + bw * 0.9, nx, ny + bw)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = 'rgba(154,52,18,0.55)'
        ctx.lineWidth = Math.max(0.6, r * 0.022)
        for (const f of [0.3, 0.55, 0.75]) {
          const fx = nx + L * f
          const hy = bw * (1 - f * 0.85)
          ctx.beginPath()
          ctx.moveTo(fx - r * 0.02, ny - hy + r * 0.03 * f)
          ctx.lineTo(fx + r * 0.03, ny + r * 0.01 + r * 0.03 * f)
          ctx.stroke()
        }
      }
    }

    // the lime scarf where the head meets the body
    {
      const k = pop(0.25)
      if (k > 0) {
        const sy = y + r * 0.84
        const w = r * 1.78 * k
        const h = r * 0.3 * k
        // the tail hangs and sways in the wind
        const sway = Math.sin(now / 700) * 0.12 + gust * 0.004
        ctx.save()
        ctx.translate(x + r * 0.42, sy + h * 0.2)
        ctx.rotate(0.12 + sway)
        const tl = r * 0.85 * k
        const tw = r * 0.27 * k
        const tg = ctx.createLinearGradient(-tw / 2, 0, tw / 2, 0)
        tg.addColorStop(0, '#a8d419')
        tg.addColorStop(0.5, '#d4fb5f')
        tg.addColorStop(1, '#9cc513')
        ctx.fillStyle = tg
        roundRect(-tw / 2, 0, tw, tl, tw * 0.25)
        ctx.fill()
        ctx.fillStyle = 'rgba(76,100,6,0.45)'
        for (let i = 1; i < 4; i++) ctx.fillRect(-tw / 2, (tl * i) / 4.2, tw, Math.max(0.8, r * 0.035))
        ctx.strokeStyle = '#a3cc17'
        ctx.lineWidth = Math.max(0.8, r * 0.03)
        for (let i = 0; i < 4; i++) {
          const fx = -tw / 2 + (tw * (i + 0.5)) / 4
          ctx.beginPath()
          ctx.moveTo(fx, tl - 1)
          ctx.lineTo(fx + Math.sin(now / 300 + i) * r * 0.03, tl + r * 0.12)
          ctx.stroke()
        }
        ctx.restore()
        // the wrap
        const g = ctx.createLinearGradient(0, sy - h / 2, 0, sy + h / 2)
        g.addColorStop(0, '#e1fd86')
        g.addColorStop(0.45, LIME)
        g.addColorStop(1, '#93ba10')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.ellipse(x, sy, w / 2, h / 2, 0, 0, TAU)
        ctx.fill()
        ctx.save()
        ctx.beginPath()
        ctx.ellipse(x, sy, w / 2, h / 2, 0, 0, TAU)
        ctx.clip()
        ctx.strokeStyle = 'rgba(76,100,6,0.35)'
        ctx.lineWidth = Math.max(0.7, r * 0.03)
        for (let i = -6; i <= 6; i++) {
          ctx.beginPath()
          ctx.moveTo(x + i * r * 0.16, sy - h)
          ctx.lineTo(x + i * r * 0.16 + h * 0.6, sy + h)
          ctx.stroke()
        }
        ctx.restore()
        // the knot
        ctx.fillStyle = '#b4de1f'
        ctx.beginPath()
        ctx.ellipse(x + r * 0.42, sy + h * 0.1, r * 0.15 * k, r * 0.13 * k, 0, 0, TAU)
        ctx.fill()
      }
    }

    // hat: a knitted lime beanie on two balls, a top hat on three
    const k = pop(full ? 0.5 : 0.4)
    if (k <= 0) return
    ctx.save()
    ctx.translate(x, y - r * 0.62)
    ctx.rotate(-0.1 + Math.sin(now / 1500) * 0.015)
    ctx.scale(k, k)
    if (full) {
      const bw = r * 1.02
      const ch = r * 0.95
      const cw = r * 0.6
      // brim
      const bg = ctx.createLinearGradient(0, -r * 0.08, 0, r * 0.12)
      bg.addColorStop(0, '#3a3c43')
      bg.addColorStop(1, '#0d0e11')
      ctx.fillStyle = bg
      ctx.beginPath()
      ctx.ellipse(0, 0, bw, r * 0.14, 0, 0, TAU)
      ctx.fill()
      // crown, a cylinder: lit on the left
      const cg = ctx.createLinearGradient(-cw, 0, cw, 0)
      cg.addColorStop(0, '#202227')
      cg.addColorStop(0.28, '#4a4d56')
      cg.addColorStop(0.55, '#1c1d22')
      cg.addColorStop(1, '#0b0b0e')
      ctx.fillStyle = cg
      ctx.beginPath()
      ctx.moveTo(-cw, 0)
      ctx.lineTo(-cw * 0.94, -ch)
      ctx.lineTo(cw * 0.94, -ch)
      ctx.lineTo(cw, 0)
      ctx.ellipse(0, 0, cw, r * 0.09, 0, 0, Math.PI)
      ctx.closePath()
      ctx.fill()
      // lime band
      ctx.fillStyle = LIME
      ctx.beginPath()
      ctx.moveTo(-cw * 0.99, -r * 0.08)
      ctx.lineTo(-cw * 0.975, -r * 0.27)
      ctx.lineTo(cw * 0.975, -r * 0.27)
      ctx.lineTo(cw * 0.99, -r * 0.08)
      ctx.closePath()
      ctx.fill()
      // top, with a cap of snow on it
      ctx.fillStyle = '#2a2c32'
      ctx.beginPath()
      ctx.ellipse(0, -ch, cw * 0.94, r * 0.08, 0, 0, TAU)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.moveTo(-cw * 0.9, -ch)
      ctx.quadraticCurveTo(-cw * 0.5, -ch - r * 0.16, 0, -ch - r * 0.1)
      ctx.quadraticCurveTo(cw * 0.5, -ch - r * 0.2, cw * 0.9, -ch)
      ctx.quadraticCurveTo(0, -ch + r * 0.05, -cw * 0.9, -ch)
      ctx.fill()
      // and a little on the brim
      ctx.beginPath()
      ctx.ellipse(-bw * 0.72, -r * 0.05, r * 0.2, r * 0.06, 0, 0, TAU)
      ctx.fill()
    } else {
      // beanie: a dome with ribs, a folded cuff and a white pompom
      const hw = r * 0.82
      const hh = r * 0.62
      const g = ctx.createLinearGradient(-hw, -hh, hw, 0)
      g.addColorStop(0, '#e3fd8c')
      g.addColorStop(0.5, LIME)
      g.addColorStop(1, '#8fb50f')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-hw, 0)
      ctx.bezierCurveTo(-hw, -hh * 1.25, hw, -hh * 1.25, hw, 0)
      ctx.closePath()
      ctx.fill()
      ctx.save()
      ctx.clip()
      ctx.strokeStyle = 'rgba(76,100,6,0.3)'
      ctx.lineWidth = Math.max(0.7, r * 0.04)
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath()
        ctx.moveTo(i * hw * 0.22, 0)
        ctx.quadraticCurveTo(i * hw * 0.16, -hh * 0.6, 0, -hh * 1.05)
        ctx.stroke()
      }
      ctx.restore()
      const cg = ctx.createLinearGradient(0, -r * 0.2, 0, r * 0.08)
      cg.addColorStop(0, '#d2f752')
      cg.addColorStop(1, '#9cc515')
      ctx.fillStyle = cg
      roundRect(-hw * 1.04, -r * 0.2, hw * 2.08, r * 0.28, r * 0.12)
      ctx.fill()
      ctx.strokeStyle = 'rgba(76,100,6,0.35)'
      ctx.lineWidth = Math.max(0.6, r * 0.025)
      for (let i = -7; i <= 7; i++) {
        ctx.beginPath()
        ctx.moveTo(i * hw * 0.14, -r * 0.18)
        ctx.lineTo(i * hw * 0.14, r * 0.06)
        ctx.stroke()
      }
      // a fluffy pompom: a cluster of soft tufts
      const pr = r * 0.22
      const py0 = -hh * 0.95 - pr * 0.8
      const pg = ctx.createRadialGradient(-pr * 0.35, py0 - pr * 0.4, 0, 0, py0, pr * 1.3)
      pg.addColorStop(0, '#ffffff')
      pg.addColorStop(0.6, '#f1f5fa')
      pg.addColorStop(1, '#c4d0e0')
      ctx.fillStyle = pg
      ctx.beginPath()
      ctx.arc(0, py0, pr, 0, TAU)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.3
        const px = Math.cos(a) * pr * 0.72
        const py = py0 + Math.sin(a) * pr * 0.72
        ctx.moveTo(px + pr * 0.42, py)
        ctx.arc(px, py, pr * 0.42, 0, TAU)
      }
      ctx.fill()
    }
    ctx.restore()
  }

  function twigArm(x0, y0, s, len, ang, scaleR) {
    // ang: angle above horizontal (negative = up), mirrored by s
    const ex = x0 + s * Math.cos(ang) * len
    const ey = y0 + Math.sin(ang) * len
    const mx = x0 + (ex - x0) * 0.5 + s * scaleR * 0.02
    const my = y0 + (ey - y0) * 0.5 + scaleR * 0.04
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#6b4423'
    ctx.lineWidth = Math.max(1.6, scaleR * 0.075)
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.quadraticCurveTo(mx, my, ex, ey)
    ctx.stroke()
    ctx.strokeStyle = '#8a5a30'
    ctx.lineWidth = Math.max(0.6, scaleR * 0.025)
    ctx.beginPath()
    ctx.moveTo(x0, y0 - scaleR * 0.01)
    ctx.quadraticCurveTo(mx, my - scaleR * 0.02, ex, ey)
    ctx.stroke()
    // twigs
    ctx.strokeStyle = '#6b4423'
    ctx.lineWidth = Math.max(1, scaleR * 0.045)
    const t1x = x0 + (ex - x0) * 0.62
    const t1y = y0 + (ey - y0) * 0.62
    ctx.beginPath()
    ctx.moveTo(t1x, t1y)
    ctx.lineTo(t1x + s * scaleR * 0.12, t1y - scaleR * 0.3)
    ctx.moveTo(ex, ey)
    ctx.lineTo(ex + s * scaleR * 0.2, ey - scaleR * 0.12)
    ctx.moveTo(ex, ey)
    ctx.lineTo(ex + s * scaleR * 0.06, ey - scaleR * 0.22)
    ctx.stroke()
  }

  function drawBits() {
    for (const p of bits) {
      const a = Math.min(1, p.life * 2)
      if (p.star) star(p.x, p.y, p.r * a, a, p.lime ? LIME : '#ffffff', false)
      else if (p.puff) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r)
        g.addColorStop(0, 'rgba(255,255,255,0.95)')
        g.addColorStop(0.55, 'rgba(240,246,252,0.6)')
        g.addColorStop(1, 'rgba(225,235,248,0)')
        ctx.globalAlpha = Math.min(1, p.life * 2.2)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, TAU)
        ctx.fill()
      } else if (p.chunk) {
        // a lumpy bit of packed snow, lit from above
        ctx.globalAlpha = Math.min(1, p.life * 3)
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        const g = ctx.createRadialGradient(-p.r * 0.35, -p.r * 0.4, 0, 0, 0, p.r * 1.1)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(0.6, '#eef3f9')
        g.addColorStop(1, '#bccbdf')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(p.r, 0)
        for (let k = 1; k <= 6; k++) {
          const a2 = (k / 6) * TAU
          const rr = p.r * (0.78 + 0.22 * Math.sin(k * 2.7 + p.r))
          ctx.lineTo(Math.cos(a2) * rr, Math.sin(a2) * rr)
        }
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = 'rgba(110,140,185,0.45)'
        ctx.lineWidth = 0.8
        ctx.stroke()
        ctx.restore()
      } else {
        ctx.globalAlpha = a * 0.9
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, TAU)
        ctx.fill()
        if (p.r > 1.6) {
          ctx.strokeStyle = 'rgba(120,150,190,0.35)'
          ctx.lineWidth = 0.6
          ctx.stroke()
        }
      }
    }
    ctx.globalAlpha = 1
  }

  function draw(now) {
    const dk = !!isDark()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    // far snow behind the drifts
    let i = 0
    for (; i < flakes.length && flakes[i].z < 0.55; i++) if (flakes[i].kind !== 'bokeh') drawFlake(flakes[i], dk)
    ctx.globalAlpha = 1

    for (const s of surfs) drawPile(s, dk, now)

    if (play) {
      const order = [...balls].sort((a, b) => b.y - a.y)
      for (const b of order) {
        drawBall(b, dk)
        for (const c of balls) if (c.on === b) drawContact(c, b)
      }
      for (const chain of snowmen()) dressSnowman(chain, now)
    }

    // near snow in front of everything
    for (let j = i; j < flakes.length; j++) if (flakes[j].kind !== 'bokeh') drawFlake(flakes[j], dk)
    for (const f of flakes) if (f.kind === 'bokeh') drawFlake(f, dk)
    ctx.globalAlpha = 1
    drawBits()

    if (play && !played) {
      const comp = surfs.find((s) => !s.ground && s.w > 260)
      ctx.font = '500 12px Inter, system-ui, sans-serif'
      // only where it fits beside the composer's corner (on phones it would sit on the subtitle)
      if (comp && W > 640 && ctx.measureText(t('snow.hint')).width < comp.w - 60) {
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(now / 600)
        ctx.fillStyle = dk ? '#c8ccd3' : '#6b7280'
        ctx.textAlign = 'right'
        ctx.fillText(t('snow.hint'), comp.x + comp.w - 18, comp.y - comp.max - 8)
        ctx.globalAlpha = 1
      }
    }

    if (cheer) {
      const age = (now - cheer.t) / 1000
      if (age > 2.8) cheer = null
      else {
        const a = Math.min(1, age * 4, (2.8 - age) * 2)
        const k = easeOutBack(clamp(age / 0.4, 0, 1))
        ctx.font = '600 13px Inter, system-ui, sans-serif'
        const text = t('snow.done')
        const w = ctx.measureText(text).width + 24
        const x = clamp(cheer.x, w / 2 + 4, W - w / 2 - 4)
        const y = Math.max(18, cheer.y - age * 8)
        ctx.save()
        ctx.globalAlpha = a
        ctx.translate(x, y)
        ctx.scale(k, k)
        ctx.shadowColor = 'rgba(198,244,50,0.45)'
        ctx.shadowBlur = 16
        ctx.fillStyle = LIME
        roundRect(-w / 2, -15, w, 30, 15)
        ctx.fill()
        ctx.shadowBlur = 0
        ctx.fillStyle = '#0b0b0d'
        ctx.textAlign = 'center'
        ctx.fillText(text, 0, 4.5)
        ctx.restore()
      }
    }
  }

  // ───── loop ─────
  const frame = (now) => {
    raf = requestAnimationFrame(frame)
    if (!visible || document.hidden) {
      last = now
      return
    }
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (W !== Math.round(host.clientWidth) || H !== Math.round(host.clientHeight)) resize()
    step(dt, now)
    draw(now)
  }

  const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => (visible = en.isIntersecting)) : null
  io?.observe(host)
  resize()
  raf = requestAnimationFrame(frame)

  return () => {
    cancelAnimationFrame(raf)
    io?.disconnect()
    host.classList.remove('snow-grab', 'snow-grabbing')
    host.removeEventListener('pointermove', onMove)
    host.removeEventListener('pointerleave', onLeave)
    host.removeEventListener('pointerdown', onDown, true)
    host.removeEventListener('pointerup', onUp)
    host.removeEventListener('pointercancel', onUp)
    host.removeEventListener('dblclick', onDbl)
    host.removeEventListener('touchstart', onTouch)
    host.removeEventListener('touchmove', onTouchMove)
  }
}
