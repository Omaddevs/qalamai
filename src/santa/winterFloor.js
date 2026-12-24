// The winter floor of the home hero (WinterFloor.jsx): soft snow hills along the bottom edge, snowy
// fir sprigs with red berries in both corners and snowflakes lying on the snow.
//
// Everything is painted once into bitmaps; a frame only places them: the sprigs sway in a light wind,
// shiver when the pointer brushes them (shaking powder off their snow caps) and the snow twinkles.
// The snow engine's own drift (snowEngine.js) lies in front of these hills.

const TAU = Math.PI * 2

function rng(seed) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function layer(w, h, sc) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w * sc))
  c.height = Math.max(1, Math.ceil(h * sc))
  const ctx = c.getContext('2d')
  ctx.scale(sc, sc)
  return [c, ctx]
}

// ───────────── snow hills ─────────────

/** Hills as half-ellipses with soft shoulders, standing on the bottom edge y = H. */
function makeHills(rand, W, s, row) {
  const out = []
  let x = -60 * s
  while (x < W + 60 * s) {
    const w = (row === 'back' ? 130 + rand() * 220 : 150 + rand() * 280) * s
    const cx = x + w / 2
    const edge = Math.min(1, Math.abs(cx / W - 0.5) * 2) // 0 middle … 1 corners
    const base = row === 'back' ? 64 + rand() * 26 : 42 + rand() * 22
    const h = base * s * (0.6 + 0.6 * edge * edge)
    out.push({ cx, w, h })
    x += w * (row === 'back' ? 0.5 + rand() * 0.25 : 0.45 + rand() * 0.3)
  }
  return out
}

const hillY = (hl, x, H) => {
  const u = (x - hl.cx) / (hl.w / 2)
  if (u <= -1 || u >= 1) return H
  return H - hl.h * Math.pow(1 - u * u, 0.62)
}

function paintHills(ctx, hills, H, dk, back) {
  for (const hl of hills) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(hl.cx - hl.w / 2, H + 2)
    for (let x = hl.cx - hl.w / 2; x <= hl.cx + hl.w / 2; x += 3) ctx.lineTo(x, hillY(hl, x, H))
    ctx.lineTo(hl.cx + hl.w / 2, H + 2)
    ctx.closePath()
    const g = ctx.createRadialGradient(hl.cx - hl.w * 0.16, H - hl.h * 0.9, 0, hl.cx - hl.w * 0.05, H - hl.h * 0.3, hl.w * 0.62)
    if (back) {
      g.addColorStop(0, dk ? '#eef3fb' : '#f8fbff')
      g.addColorStop(0.45, dk ? '#c9d6ea' : '#dde8f5')
      g.addColorStop(1, dk ? '#8ea4c6' : '#a4bcdb')
    } else {
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.38, dk ? '#f1f5fb' : '#f5f9fd')
      g.addColorStop(0.72, dk ? '#c3d2e8' : '#cfddef')
      g.addColorStop(1, dk ? '#9fb3d3' : '#98b3d6')
    }
    ctx.shadowColor = dk ? 'rgba(10,20,45,0.5)' : 'rgba(70,105,160,0.38)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetX = 3
    ctx.shadowOffsetY = -1
    ctx.fillStyle = g
    ctx.fill()
    ctx.shadowColor = 'transparent'
    // the bright crest
    ctx.beginPath()
    let first = true
    for (let x = hl.cx - hl.w * 0.36; x <= hl.cx + hl.w * 0.3; x += 3) {
      const y = hillY(hl, x, H) + 1.2
      if (first) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
      first = false
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'
    ctx.lineWidth = 1.4
    ctx.lineCap = 'round'
    ctx.stroke()
    ctx.restore()
  }
}

/** Fine sparkle dust inside what is already drawn. */
function dust(ctx, rand, W, H, n) {
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rand() < 0.7 ? 'rgba(255,255,255,0.95)' : 'rgba(170,200,240,0.8)'
    ctx.beginPath()
    ctx.arc(rand() * W, rand() * H, 0.3 + rand() * 0.7, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}

/** A white six-armed snowflake lying on the snow. */
function flake(ctx, x, y, r, rot, dk) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(1, 0.92)
  ctx.beginPath()
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6
    const c = Math.cos(a)
    const n = Math.sin(a)
    const P = (d, o) => [c * d - n * o, n * d + c * o]
    ctx.moveTo(0, 0)
    ctx.lineTo(...P(r, 0))
    for (const [d, l] of [
      [0.45, 0.32],
      [0.7, 0.24],
    ]) {
      ctx.moveTo(...P(r * d, 0))
      ctx.lineTo(...P(r * (d + l * 0.7), r * l * 0.7))
      ctx.moveTo(...P(r * d, 0))
      ctx.lineTo(...P(r * (d + l * 0.7), -r * l * 0.7))
    }
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.shadowColor = dk ? 'rgba(20,40,90,0.8)' : 'rgba(55,95,165,0.75)'
  ctx.shadowBlur = 5
  ctx.shadowOffsetY = 1
  ctx.lineWidth = Math.max(1.4, r * 0.17)
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  ctx.shadowColor = 'transparent'
  ctx.lineWidth = Math.max(0.5, r * 0.05)
  ctx.strokeStyle = 'rgba(190,215,245,0.9)'
  ctx.stroke()
  ctx.restore()
}

// ───────────── fir sprigs and berries ─────────────

const NEEDLE_BACK = ['#0a3320', '#0e3f26', '#12482b']
const NEEDLE_FRONT = ['#1a6034', '#20703d', '#2a8148', '#378f52']
const NEEDLE_LIT = ['#4ea765', '#62b874', '#7cc988']

/** One fir branch along a quadratic stem; returns points on its upper side (for snow caps). */
function sprig(ctx, rand, x0, y0, len, ang, bend, nl, s) {
  const x2 = x0 + Math.cos(ang) * len
  const y2 = y0 + Math.sin(ang) * len
  const nx = -Math.sin(ang)
  const ny = Math.cos(ang)
  const x1 = (x0 + x2) / 2 + nx * bend * len
  const y1 = (y0 + y2) / 2 + ny * bend * len
  const at = (t) => {
    const u = 1 - t
    return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]
  }
  const tan = (t) => Math.atan2(2 * (1 - t) * (y1 - y0) + 2 * t * (y2 - y1), 2 * (1 - t) * (x1 - x0) + 2 * t * (x2 - x1))
  // the twig
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.quadraticCurveTo(x1, y1, x2, y2)
  ctx.strokeStyle = '#3d2c18'
  ctx.lineWidth = 2.4 * s
  ctx.lineCap = 'round'
  ctx.stroke()
  const stepT = (2.7 * s) / len
  const needles = (pass) => {
    for (let t = 0.04; t <= 1.02; t += stepT) {
      const tt = Math.min(1, t)
      const [px, py] = at(tt)
      const a = tan(tt)
      const shape = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, tt * 1.12 + 0.05))
      for (const side of [-1, 1]) {
        const spread = (pass === 0 ? 58 : 44) + rand() * 14
        const na = a + side * (spread * Math.PI) / 180
        const l = nl * shape * (pass === 0 ? 1.08 : 0.92) * (0.82 + rand() * 0.32)
        // which way the needle faces: up-facing needles catch the light
        const up = -Math.sin(na) > 0.35
        ctx.strokeStyle = pass === 0 ? NEEDLE_BACK[Math.floor(rand() * 3)] : up && rand() < 0.55 ? NEEDLE_LIT[Math.floor(rand() * 3)] : NEEDLE_FRONT[Math.floor(rand() * 4)]
        ctx.lineWidth = (pass === 0 ? 1.35 : 1.05) * s + 0.3
        ctx.beginPath()
        ctx.moveTo(px, py)
        const mx = px + Math.cos(na) * l * 0.55 + Math.cos(a) * l * 0.08
        const my = py + Math.sin(na) * l * 0.55 + Math.sin(a) * l * 0.08
        ctx.quadraticCurveTo(mx, my, px + Math.cos(na) * l, py + Math.sin(na) * l)
        ctx.stroke()
      }
    }
  }
  needles(0)
  needles(1)
  // a tuft at the tip
  const ta = tan(1)
  for (let i = -2; i <= 2; i++) {
    const na = ta + i * 0.22
    ctx.strokeStyle = NEEDLE_FRONT[Math.floor(rand() * 4)]
    ctx.lineWidth = 1.3 * s + 0.25
    ctx.beginPath()
    ctx.moveTo(x2, y2)
    ctx.lineTo(x2 + Math.cos(na) * nl * 0.7, y2 + Math.sin(na) * nl * 0.7)
    ctx.stroke()
  }
  return { at, tan }
}

function snowCap(ctx, rand, pts, s) {
  // a lumpy cushion of snow: a row of overlapping circles, shaded underneath
  const path = () => {
    ctx.beginPath()
    for (const [x, y, r] of pts) {
      ctx.moveTo(x + r, y)
      ctx.arc(x, y, r, 0, TAU)
    }
  }
  ctx.save()
  path()
  ctx.shadowColor = 'rgba(40,70,110,0.35)'
  ctx.shadowBlur = 5 * s
  ctx.shadowOffsetY = 2 * s
  ctx.fillStyle = '#e4edf7'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  for (const [x, y, r] of pts) {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, 0, x, y, r * 1.05)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.6, '#f6f9fd')
    g.addColorStop(1, '#c9d8ea')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r * 0.98, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}

/** A soft ridge of snow lying along a sprig from t0 to t1; returns points on it (for powder). */
function snowRidge(ctx, rand, g, t0, t1, th, nl, s) {
  const top = []
  const bot = []
  const n = 14
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n
    const [x, y] = g.at(t)
    const a = g.tan(t)
    // the normal that points up
    let nx = Math.sin(a)
    let ny = -Math.cos(a)
    if (ny > 0) {
      nx = -nx
      ny = -ny
    }
    const u = i / n
    const h = th * Math.pow(Math.sin(Math.PI * u), 0.7) * (0.85 + 0.3 * Math.sin(u * 17 + t0 * 40))
    const lift = nl * 0.12
    top.push([x + nx * (lift + h), y + ny * (lift + h)])
    bot.push([x - nx * nl * 0.05, y - ny * nl * 0.05])
  }
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(bot[0][0], bot[0][1])
  for (let i = 1; i < top.length; i++) {
    const [x0, y0] = top[i - 1]
    const [x1, y1] = top[i]
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
  }
  ctx.lineTo(top[n][0], top[n][1])
  for (let i = n; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1])
  ctx.closePath()
  let minY = Infinity
  let maxY = -Infinity
  for (const [, y] of [...top, ...bot]) {
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const gr = ctx.createLinearGradient(0, minY, 0, maxY)
  gr.addColorStop(0, '#ffffff')
  gr.addColorStop(0.55, '#f4f8fc')
  gr.addColorStop(1, '#bfd0e4')
  ctx.shadowColor = 'rgba(30,60,100,0.35)'
  ctx.shadowBlur = 4 * s
  ctx.shadowOffsetY = 1.5 * s
  ctx.fillStyle = gr
  ctx.fill()
  ctx.shadowColor = 'transparent'
  // the lit crest
  ctx.beginPath()
  top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + 0.8) : ctx.moveTo(x, y + 0.8)))
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 1.1
  ctx.stroke()
  ctx.restore()
  return top.filter((_, i) => i % 3 === 1).map(([x, y]) => [x, y, th])
}

function berry(ctx, x, y, r) {
  ctx.save()
  ctx.shadowColor = 'rgba(60,0,0,0.4)'
  ctx.shadowBlur = r * 0.6
  ctx.shadowOffsetY = r * 0.25
  const g = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r)
  g.addColorStop(0, '#ff8a80')
  g.addColorStop(0.25, '#f2333a')
  g.addColorStop(0.7, '#c4121d')
  g.addColorStop(1, '#6e0510')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
  ctx.restore()
  // gloss and the little dark eye
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.ellipse(x - r * 0.36, y - r * 0.4, r * 0.24, r * 0.15, -0.6, 0, TAU)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.3)'
  ctx.beginPath()
  ctx.arc(x + r * 0.42, y + r * 0.38, r * 0.16, 0, TAU)
  ctx.fill()
  ctx.fillStyle = 'rgba(50,10,5,0.7)'
  ctx.beginPath()
  ctx.arc(x + r * 0.2, y + r * 0.55, r * 0.07, 0, TAU)
  ctx.fill()
}

/**
 * A corner bunch: fir sprigs fanning out of the snow with a cluster of berries.
 * mirror = 1 for the left corner, -1 for the right. Returns the sprite with its pivot (the base).
 */
function bunch(sc, s, mirror, seed) {
  const rand = rng(seed)
  const W = 300 * s
  const H = 150 * s
  const [c, ctx] = layer(W, H, sc)
  const px = mirror > 0 ? W * 0.38 : W * 0.62
  const py = H - 22 * s
  ctx.save()
  // draw as if on the left, mirror for the right
  if (mirror < 0) {
    ctx.translate(W, 0)
    ctx.scale(-1, 1)
  }
  const bx = W * 0.38
  const D = (d) => (d * Math.PI) / 180
  const caps = []
  const branches = [
    [D(-174), 120, -0.12, 16],
    [D(-148), 132, 0.06, 17],
    [D(-112), 84, -0.05, 14],
    [D(-66), 104, -0.1, 16],
    [D(-30), 128, 0.08, 17],
    [D(-6), 96, -0.1, 14],
  ]
  for (const [a, l, bend, nl] of branches) {
    const sx = bx + (rand() - 0.5) * 10 * s
    const sy = py + rand() * 6 * s
    const g = sprig(ctx, rand, sx, sy, l * s * (0.92 + rand() * 0.16), a + (rand() - 0.5) * 0.08, bend, nl * s, s)
    // a side twig on the longer ones
    if (l > 110) {
      const [tx, ty] = g.at(0.42)
      const side = a < D(-90) ? 1 : -1
      sprig(ctx, rand, tx, ty, l * s * 0.42, g.tan(0.42) + side * 0.55, 0.05, nl * s * 0.75, s)
    }
    // snow lying along the upper side of the sprig
    if (rand() < 0.85) {
      const t0 = 0.22 + rand() * 0.25
      const t1 = Math.min(0.92, t0 + 0.3 + rand() * 0.2)
      const th = (5 + rand() * 4) * s
      caps.push(...snowRidge(ctx, rand, g, t0, t1, th, nl * s, s))
    }
  }
  // the berries, back to front
  const berries = []
  const cx0 = bx + 34 * s
  const cy0 = py - 26 * s
  const layout = [
    [-18, -6, 10.5],
    [2, -14, 11],
    [20, -4, 10],
    [-8, 10, 11.5],
    [12, 12, 10.5],
    [-26, 14, 9],
    [30, 14, 9.5],
  ]
  for (const [dx, dy, r] of layout) berries.push([cx0 + dx * s, cy0 + dy * s, r * s * (0.95 + rand() * 0.1)])
  berries.sort((a, b) => a[1] - b[1])
  for (const [x, y, r] of berries) berry(ctx, x, y, r)
  // a few dabs of snow on the berries
  snowCap(ctx, rand, [[berries[0][0] + 2 * s, berries[0][1] - berries[0][2] * 0.85, 4.5 * s], [berries[0][0] - 3 * s, berries[0][1] - berries[0][2] * 0.7, 3.2 * s]], s)
  snowCap(ctx, rand, [[berries[3][0], berries[3][1] - berries[3][2] * 0.85, 4 * s]], s)
  ctx.restore()
  const fix = (p) => (mirror < 0 ? [W - p[0], p[1], p[2]] : p)
  return { cv: c, w: W, h: H, px, py, caps: caps.map(fix) }
}

function glintSprite(sc) {
  const S = 24
  const [c, ctx] = layer(S, S, sc)
  const m = S / 2
  const g = ctx.createRadialGradient(m, m, 0, m, m, m * 0.35)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(210,230,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  for (const [w, h] of [
    [m, 0.8],
    [0.8, m],
  ]) {
    const lg = ctx.createRadialGradient(m, m, 0, m, m, m)
    lg.addColorStop(0, 'rgba(255,255,255,0.95)')
    lg.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = lg
    ctx.beginPath()
    ctx.ellipse(m, m, w, h, 0, 0, TAU)
    ctx.fill()
  }
  return c
}

// ───────────── the engine ─────────────

/**
 * @param {{ host: HTMLElement, canvas: HTMLCanvasElement, isDark: () => boolean }} o
 * @returns {() => void} stop
 */
export function startWinterFloor({ host, canvas, isDark }) {
  const ctx = canvas.getContext('2d')
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let W = 0
  let H = 0
  let s = 1
  let dpr = 1
  let key = ''
  let back = null
  let front = null
  let glint = null
  let sparks = []
  const sides = [
    { mirror: 1, sp: null, ang: 0, v: 0, x: 0, cool: 0 },
    { mirror: -1, sp: null, ang: 0, v: 0, x: 0, cool: 0 },
  ]
  let powder = []

  function build() {
    const hr = host.getBoundingClientRect()
    const dk = isDark()
    s = Math.max(0.5, Math.min(1, hr.width / 1150))
    W = hr.width
    H = Math.round(165 * s)
    dpr = Math.min(2, window.devicePixelRatio || 1)
    const k = `${Math.round(W)}:${dpr}:${dk}`
    if (k === key) return
    key = k
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    canvas.style.height = `${H}px`
    const rand = rng(7)
    const backHills = makeHills(rand, W, s, 'back')
    const frontHills = makeHills(rand, W, s, 'front')
    let bx
    ;[back, bx] = layer(W, H, dpr)
    paintHills(bx, backHills, H, dk, true)
    dust(bx, rand, W, H, W * 0.5)
    // the hills' top line, for the falling snow to lie on (Snow.jsx reads host.__snowLift)
    const lift = new Float32Array(Math.ceil(W) + 1)
    for (let x = 0; x <= W; x++) {
      let top = H
      for (const hl of backHills) top = Math.min(top, hillY(hl, x, H))
      for (const hl of frontHills) top = Math.min(top, hillY(hl, x, H))
      lift[x] = Math.max(0, H - top - 3)
    }
    host.__snowLift = (x) => lift[Math.max(0, Math.min(lift.length - 1, Math.round(x)))]
    let fx
    ;[front, fx] = layer(W, H, dpr)
    paintHills(fx, frontHills, H, dk, false)
    dust(fx, rand, W, H, W * 0.9)
    // snowflakes lying on the front hills
    const topAt = (x) => Math.min(...frontHills.map((hl) => hillY(hl, x, H)))
    const nFl = Math.max(4, Math.round(W / 130))
    for (let i = 0; i < nFl; i++) {
      const x = ((i + 0.5 + (rand() - 0.5) * 0.6) / nFl) * W
      const top = topAt(x)
      if (top > H - 8 * s) continue
      const y = top + (H - top) * (0.35 + rand() * 0.4)
      flake(fx, x, y, (9 + rand() * 8) * Math.max(0.7, s), rand() * TAU, dk)
    }
    // twinkles on the crests
    sparks = []
    for (let i = 0; i < Math.round(W / 26); i++) {
      const x = rand() * W
      const top = topAt(x)
      if (top > H - 6) continue
      sparks.push({ x, y: top + 2 + rand() * (H - top) * 0.5, s: (2.2 + rand() * 2.8) * s, sp: 0.5 + rand() * 1.3, ph: rand() * TAU })
    }
    const sc = dpr
    glint = glintSprite(sc)
    sides[0].sp = bunch(sc, s, 1, 101)
    sides[1].sp = bunch(sc, s, -1, 202)
    sides[0].x = -38 * s
    sides[1].x = W - sides[1].sp.w + 38 * s
    // the falling snow keeps off the corner sprigs: a cap over the branches with the hills
    // behind them looked half buried (Snow.jsx reads host.__snowSide)
    host.__snowSide = Math.round(225 * s)
  }

  // ── pointer: brushing a bunch shakes it ──
  let last = { x: 0, y: 0, t: 0 }
  const onMove = (e) => {
    const r = canvas.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const now = performance.now()
    const vx = ((x - last.x) / Math.max(8, now - last.t)) * 1000
    last = { x, y, t: now }
    if (y < 0 || y > H) return
    for (const sd of sides) {
      if (!sd.sp) continue
      if (x < sd.x + 20 * s || x > sd.x + sd.sp.w - 20 * s || y < H - sd.sp.h) continue
      sd.v += Math.max(-1.6, Math.min(1.6, vx * 0.0011))
      if (Math.abs(vx) > 250 && now - sd.cool > 160) {
        sd.cool = now
        shake(sd, Math.min(14, 4 + Math.abs(vx) / 120))
      }
    }
  }
  function shake(sd, n) {
    const caps = sd.sp.caps
    if (!caps.length) return
    for (let i = 0; i < n; i++) {
      const [cx, cy, r] = caps[Math.floor(Math.random() * caps.length)]
      const [x, y] = place(sd, cx + (Math.random() - 0.5) * r, cy - r * 0.3)
      powder.push({ x, y, vx: (Math.random() - 0.5) * 60 + sd.v * 40, vy: -20 - Math.random() * 40, r: (0.8 + Math.random() * 1.6) * Math.max(0.7, s), life: 1 })
    }
    if (powder.length > 160) powder = powder.slice(-160)
  }
  const place = (sd, x, y) => {
    const dx = x - sd.sp.px
    const dy = y - sd.sp.py
    const c = Math.cos(sd.ang)
    const n = Math.sin(sd.ang)
    return [sd.x + sd.sp.px + dx * c - dy * n, H - sd.sp.h + sd.sp.py + dx * n + dy * c]
  }
  window.addEventListener('pointermove', onMove, { passive: true })

  function draw(now, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.drawImage(back, 0, 0, W, H)
    const tt = now / 1000
    for (const sd of sides) {
      const sp = sd.sp
      // a springy sway, plus a breath of wind
      const wind = reduce ? 0 : Math.sin(tt * 0.9 + sd.mirror) * 0.012 + Math.sin(tt * 2.3 + sd.mirror * 2) * 0.004
      sd.v += (-(sd.ang - wind) * 60 - sd.v * 4.2) * dt
      sd.ang += sd.v * dt
      ctx.save()
      ctx.translate(sd.x + sp.px, H - sp.h + sp.py)
      ctx.rotate(sd.ang)
      ctx.drawImage(sp.cv, -sp.px, -sp.py, sp.w, sp.h)
      ctx.restore()
    }
    ctx.drawImage(front, 0, 0, W, H)
    // twinkles
    ctx.globalCompositeOperation = 'lighter'
    for (const g of sparks) {
      const a = Math.pow(Math.max(0, Math.sin(tt * g.sp + g.ph)), 16)
      if (a < 0.04) continue
      const size = g.s * (2 + a * 3)
      ctx.globalAlpha = a
      ctx.drawImage(glint, g.x - size / 2, g.y - size / 2, size, size)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    // powder shaken off the sprigs
    if (powder.length) {
      ctx.fillStyle = '#ffffff'
      for (const p of powder) {
        p.vy += 260 * dt
        p.vx *= 0.98
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.life -= dt * 0.8
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5))
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, TAU)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      powder = powder.filter((p) => p.life > 0 && p.y < H + 4)
    }
  }

  let raf = 0
  let prev = performance.now()
  let visible = true
  let frame = 0
  function loop(now) {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - prev) / 1000)
    if (!visible || document.hidden) {
      prev = now
      return
    }
    // calm: 30 frames a second is plenty for twinkles and wind
    const calm = !powder.length && Math.abs(sides[0].v) + Math.abs(sides[1].v) < 0.05
    if (calm && ++frame % 2) return
    prev = now
    draw(now, dt)
  }

  const ro = new ResizeObserver(() => build())
  ro.observe(host)
  const io = new IntersectionObserver((es) => {
    visible = es[0].isIntersecting
  })
  io.observe(canvas)
  build()
  raf = requestAnimationFrame(loop)

  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    io.disconnect()
    window.removeEventListener('pointermove', onMove)
    delete host.__snowLift
    delete host.__snowSide
  }
}
