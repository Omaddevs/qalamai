// New Year ornaments hanging from the top of the home hero (Ornaments.jsx).
//
// Each ornament hangs on a string that behaves like a short elastic cord: it sways in a light breeze,
// can be grabbed and pulled (the string stretches and snaps back), flicked so it spins, and it clinks
// against its neighbours with a small glass-bell sound (off when the Qorbobo music is muted).
//
// The ornaments are painted once into sprites (gradients, glitter, gold) and then only moved, so a
// frame costs a handful of drawImage calls. The canvas takes no pointer events: the window listens
// and only takes a press that starts on an ornament.

const TAU = Math.PI * 2
const G = 1700 // gravity, px/s²
const STEP = 1 / 120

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
  c.width = Math.ceil(w * sc)
  c.height = Math.ceil(h * sc)
  const ctx = c.getContext('2d')
  ctx.scale(sc, sc)
  return [c, ctx]
}

const LIGHT = (() => {
  const l = [-0.45, -0.6, 0.66]
  const n = Math.hypot(...l)
  return l.map((v) => v / n)
})()

/** Glitter over whatever is already drawn (source-atop keeps it inside the shape). */
function glitter(ctx, rand, { x, y, w, h, count, rmin, rmax, colors, shade }) {
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < count; i++) {
    const px = x + rand() * w
    const py = y + rand() * h
    const b = Math.max(0, Math.min(0.999, (shade ? shade(px, py) : 0.5) + (rand() - 0.5) * 0.55))
    ctx.fillStyle = colors[Math.floor(b * colors.length)]
    ctx.globalAlpha = 0.55 + rand() * 0.45
    const r = rmin + rand() * (rmax - rmin)
    ctx.beginPath()
    if (rand() < 0.5) ctx.arc(px, py, r, 0, TAU)
    else ctx.rect(px - r, py - r, r * 1.7, r * 1.7)
    ctx.fill()
  }
  ctx.restore()
}

/** How lit a point on a ball is (0 dark … 1 bright), for a light from the upper left. */
const sphereShade = (cx, cy, r) => (px, py) => {
  const nx = (px - cx) / r
  const ny = (py - cy) / r
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
  const d = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
  return Math.max(0, Math.min(1, d * 0.85 + 0.12))
}

const GOLD_GLITTER = ['#5a3b0b', '#80571a', '#a8782a', '#cf9f3e', '#e8c15e', '#f7dc85', '#fff0bd', '#fffbe8']
const FINE_GOLD = ['#7d5719', '#b2832f', '#dcb24f', '#f3d585', '#fff3c9']

function metalGradient(ctx, x0, x1) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0)
  g.addColorStop(0, '#6b4c15')
  g.addColorStop(0.18, '#e9cf7e')
  g.addColorStop(0.32, '#fff6d2')
  g.addColorStop(0.5, '#b8902f')
  g.addColorStop(0.7, '#f4dc92')
  g.addColorStop(1, '#5e420f')
  return g
}

/** The crown-shaped metal cap with its wire loop; returns the loop's top (the hook). */
function drawCap(ctx, cx, top, w, h) {
  // the loop
  ctx.save()
  ctx.lineWidth = 1.3
  ctx.strokeStyle = '#b48a32'
  ctx.beginPath()
  ctx.ellipse(cx, top - h * 0.28, h * 0.36, h * 0.5, 0, 0, TAU)
  ctx.stroke()
  ctx.lineWidth = 0.55
  ctx.strokeStyle = '#fff0b8'
  ctx.beginPath()
  ctx.ellipse(cx - 0.3, top - h * 0.3, h * 0.36, h * 0.5, 0, Math.PI * 1.05, Math.PI * 1.6)
  ctx.stroke()
  ctx.restore()
  // the crown
  const x0 = cx - w / 2
  ctx.beginPath()
  ctx.moveTo(x0 + 1, top)
  ctx.lineTo(x0 + w - 1, top)
  ctx.quadraticCurveTo(x0 + w, top, x0 + w, top + 1.5)
  ctx.lineTo(x0 + w, top + h * 0.62)
  const teeth = 6
  for (let i = teeth; i >= 0; i--) {
    const tx = x0 + (w * i) / teeth
    ctx.lineTo(tx, top + (i % 2 ? h : h * 0.62))
  }
  ctx.lineTo(x0, top + 1.5)
  ctx.quadraticCurveTo(x0, top, x0 + 1, top)
  ctx.closePath()
  ctx.fillStyle = metalGradient(ctx, x0, x0 + w)
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.strokeStyle = 'rgba(80,52,10,0.45)'
  ctx.lineWidth = 0.6
  for (let i = 1; i < teeth; i++) {
    const tx = x0 + (w * i) / teeth
    ctx.beginPath()
    ctx.moveTo(tx, top + 1)
    ctx.lineTo(tx, top + h)
    ctx.stroke()
  }
  const sh = ctx.createLinearGradient(0, top, 0, top + h)
  sh.addColorStop(0, 'rgba(255,255,255,0.45)')
  sh.addColorStop(0.35, 'rgba(255,255,255,0)')
  sh.addColorStop(1, 'rgba(60,35,0,0.35)')
  ctx.fillStyle = sh
  ctx.fillRect(x0, top, w, h)
  ctx.restore()
  return top - h * 0.78
}

/** Shading that makes a flat disc read as a glass ball: edge falloff, rim light, highlights. */
function ballLight(ctx, cx, cy, r, { spec = 0.75, rim = 'rgba(255,240,200,0.35)', gloss = 1 } = {}) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, TAU)
  ctx.clip()
  const edge = ctx.createRadialGradient(cx - r * 0.15, cy - r * 0.2, r * 0.55, cx, cy, r * 1.02)
  edge.addColorStop(0, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(20,8,0,0.42)')
  ctx.fillStyle = edge
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
  const rl = ctx.createRadialGradient(cx + r * 0.55, cy + r * 0.62, 0, cx + r * 0.55, cy + r * 0.62, r * 0.75)
  rl.addColorStop(0, rim)
  rl.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = rl
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
  // soft window highlight
  const hx = cx - r * 0.4
  const hy = cy - r * 0.44
  ctx.save()
  ctx.translate(hx, hy)
  ctx.rotate(-0.7)
  ctx.scale(1, 0.62)
  const sp = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42)
  sp.addColorStop(0, `rgba(255,255,255,${spec})`)
  sp.addColorStop(0.45, `rgba(255,255,255,${spec * 0.35})`)
  sp.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = sp
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.42, 0, TAU)
  ctx.fill()
  ctx.restore()
  if (gloss) {
    // the sharp spot
    ctx.fillStyle = `rgba(255,255,255,${0.9 * gloss})`
    ctx.beginPath()
    ctx.ellipse(cx - r * 0.47, cy - r * 0.5, r * 0.09, r * 0.055, -0.7, 0, TAU)
    ctx.fill()
    // a thin reflected arc on the lower right
    ctx.strokeStyle = `rgba(255,255,255,${0.28 * gloss})`
    ctx.lineWidth = r * 0.05
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.8, 0.15, 1.05)
    ctx.stroke()
  }
  ctx.restore()
}

function ballBody(ctx, cx, cy, r, stops) {
  const g = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.04, cx - r * 0.05, cy - r * 0.05, r * 1.08)
  stops.forEach(([s, c]) => g.addColorStop(s, c))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, TAU)
  ctx.fill()
}

/** A six-armed snowflake motif in gold glitter, centred at 0,0 with radius s. */
function flakeMotif(ctx, s) {
  ctx.beginPath()
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6
    const c = Math.cos(a)
    const n = Math.sin(a)
    const P = (d, off) => [c * d - n * off, n * d + c * off]
    let [x, y] = P(s, 0)
    ctx.moveTo(0, 0)
    ctx.lineTo(x, y)
    for (const [d, l] of [
      [0.42, 0.3],
      [0.68, 0.22],
    ]) {
      ;[x, y] = P(s * d, 0)
      const [x1, y1] = P(s * (d + l * 0.75), s * l * 0.7)
      const [x2, y2] = P(s * (d + l * 0.75), -s * l * 0.7)
      ctx.moveTo(x, y)
      ctx.lineTo(x1, y1)
      ctx.moveTo(x, y)
      ctx.lineTo(x2, y2)
    }
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(0.9, s * 0.1)
  ctx.strokeStyle = 'rgba(70,40,0,0.35)'
  ctx.save()
  ctx.translate(0.5, 0.7)
  ctx.stroke()
  ctx.restore()
  ctx.strokeStyle = '#e2b955'
  ctx.stroke()
  ctx.lineWidth = Math.max(0.4, s * 0.04)
  ctx.strokeStyle = '#fff0b0'
  ctx.stroke()
}

// ───────────── the sprites ─────────────

function spriteGlitterBall(sc, r) {
  const rand = rng(11)
  const bw = r * 0.95
  const W = r * 2.9
  const kx = W / 2
  const ky = bw * 0.75 + 4
  const capH = r * 0.3
  const capTop = ky + 3
  const cy = capTop + capH + r - 3
  const H = cy + r + 4
  const [c, ctx] = layer(W, H, sc)
  // the ball
  const [bc, bx] = layer(W, H, sc)
  ballBody(bx, kx, cy, r, [
    [0, '#fff4c6'],
    [0.22, '#f1d27a'],
    [0.55, '#c8962f'],
    [0.85, '#8c6117'],
    [1, '#573908'],
  ])
  glitter(bx, rand, { x: kx - r, y: cy - r, w: r * 2, h: r * 2, count: r * r * 2.6, rmin: 0.3, rmax: 0.95, colors: GOLD_GLITTER, shade: sphereShade(kx, cy, r) })
  ballLight(bx, kx, cy, r, { spec: 0.55, gloss: 0.55 })
  ctx.drawImage(bc, 0, 0, W, H)
  drawCap(ctx, kx, capTop, r * 0.5, capH)
  // the bow
  const [rc, rx] = layer(W, H, sc)
  const tail = (dir) => {
    rx.beginPath()
    rx.moveTo(kx + dir * 2, ky + 1)
    rx.bezierCurveTo(kx + dir * bw * 0.45, ky + bw * 0.35, kx + dir * bw * 0.95, ky + bw * 0.6, kx + dir * bw * 1.38, ky + bw * 1.15)
    rx.lineTo(kx + dir * bw * 1.2, ky + bw * 1.08)
    rx.lineTo(kx + dir * bw * 1.24, ky + bw * 1.28)
    rx.bezierCurveTo(kx + dir * bw * 0.8, ky + bw * 0.82, kx + dir * bw * 0.35, ky + bw * 0.55, kx - dir * 2, ky + 3)
    rx.closePath()
  }
  const loop = (dir) => {
    rx.beginPath()
    rx.moveTo(kx, ky)
    rx.bezierCurveTo(kx + dir * bw * 0.3, ky - bw * 0.72, kx + dir * bw * 1.15, ky - bw * 0.68, kx + dir * bw * 1.02, ky - bw * 0.12)
    rx.bezierCurveTo(kx + dir * bw * 0.95, ky + bw * 0.2, kx + dir * bw * 0.4, ky + bw * 0.16, kx, ky)
    rx.closePath()
  }
  const hole = (dir) => {
    rx.beginPath()
    rx.moveTo(kx + dir * bw * 0.18, ky - bw * 0.06)
    rx.bezierCurveTo(kx + dir * bw * 0.38, ky - bw * 0.48, kx + dir * bw * 0.92, ky - bw * 0.46, kx + dir * bw * 0.86, ky - bw * 0.14)
    rx.bezierCurveTo(kx + dir * bw * 0.8, ky + bw * 0.02, kx + dir * bw * 0.45, ky + bw * 0.03, kx + dir * bw * 0.18, ky - bw * 0.06)
    rx.closePath()
  }
  const ribbon = rx.createLinearGradient(kx - bw, ky - bw, kx + bw, ky + bw)
  ribbon.addColorStop(0, '#fbe6a0')
  ribbon.addColorStop(0.45, '#dcb04c')
  ribbon.addColorStop(1, '#9e7020')
  for (const d of [-1, 1]) {
    tail(d)
    rx.fillStyle = ribbon
    rx.fill()
    rx.strokeStyle = 'rgba(110,70,10,0.55)'
    rx.lineWidth = 0.6
    rx.stroke()
  }
  for (const d of [-1, 1]) {
    loop(d)
    rx.fillStyle = ribbon
    rx.fill()
    hole(d)
    const hg = rx.createLinearGradient(kx, ky - bw * 0.5, kx + d * bw * 0.9, ky)
    hg.addColorStop(0, 'rgba(120,80,18,0.7)')
    hg.addColorStop(1, 'rgba(150,105,30,0.35)')
    rx.fillStyle = hg
    rx.fill()
    loop(d)
    rx.strokeStyle = 'rgba(110,70,10,0.5)'
    rx.lineWidth = 0.6
    rx.stroke()
    // the bright fold along the top of the loop
    rx.beginPath()
    rx.moveTo(kx + d * bw * 0.12, ky - bw * 0.2)
    rx.bezierCurveTo(kx + d * bw * 0.35, ky - bw * 0.62, kx + d * bw * 0.95, ky - bw * 0.6, kx + d * bw * 0.98, ky - bw * 0.2)
    rx.strokeStyle = 'rgba(255,246,210,0.75)'
    rx.lineWidth = 0.9
    rx.stroke()
  }
  rx.beginPath()
  rx.ellipse(kx, ky, bw * 0.17, bw * 0.15, 0, 0, TAU)
  rx.fillStyle = '#d9ab45'
  rx.fill()
  glitter(rx, rand, { x: 0, y: 0, w: W, h: ky + bw * 1.3, count: W * bw * 3, rmin: 0.2, rmax: 0.6, colors: GOLD_GLITTER, shade: (px, py) => 0.75 - ((py - ky) / bw) * 0.3 - ((px - kx) / bw) * 0.12 })
  ctx.drawImage(rc, 0, 0, W, H)
  return { cv: c, w: W, h: H, hx: kx, hy: ky, cx: kx, cy, r, rope: 'ribbon', glints: glintsInBall(rand, kx, cy, r, 7) }
}

function spriteSnowBall(sc, r, body, seed) {
  const rand = rng(seed)
  const W = r * 2 + 8
  const capH = r * 0.32
  const top = capH * 0.9 + 4
  const cy = top + capH + r - 3
  const H = cy + r + 4
  const cx = W / 2
  const [c, ctx] = layer(W, H, sc)
  const [bc, bx] = layer(W, H, sc)
  ballBody(bx, cx, cy, r, body)
  // gold snowflakes laid on the sphere (foreshortened towards the edge)
  bx.save()
  bx.beginPath()
  bx.arc(cx, cy, r, 0, TAU)
  bx.clip()
  const spots = [
    [-0.32, -0.3, 0.38],
    [0.34, -0.42, 0.3],
    [0.12, 0.18, 0.4],
    [-0.55, 0.34, 0.32],
    [0.7, 0.18, 0.3],
    [-0.1, 0.78, 0.3],
    [-0.86, -0.18, 0.28],
    [0.45, 0.8, 0.26],
    [0.02, -0.86, 0.24],
  ]
  for (const [u, v, s] of spots) {
    const d = Math.min(0.98, Math.hypot(u, v))
    const ang = Math.atan2(v, u)
    bx.save()
    bx.translate(cx + u * r, cy + v * r)
    bx.rotate(ang)
    bx.scale(Math.sqrt(1 - d * d) * 0.9 + 0.1, 1)
    bx.rotate(-ang + rand() * TAU)
    flakeMotif(bx, s * r)
    bx.restore()
  }
  bx.restore()
  // glitter only on the gold (the flakes are the brightest yellow there)
  ballLight(bx, cx, cy, r, { spec: 0.6, rim: 'rgba(255,255,255,0.18)', gloss: 0.8 })
  ctx.drawImage(bc, 0, 0, W, H)
  const hook = drawCap(ctx, cx, top, r * 0.5, capH)
  return { cv: c, w: W, h: H, hx: cx, hy: hook, cx, cy, r, rope: 'thread', glints: glintsInBall(rand, cx, cy, r, 5) }
}

function spriteMirrorBall(sc, r) {
  const rand = rng(29)
  const W = r * 2 + 8
  const capH = r * 0.32
  const top = capH * 0.9 + 4
  const cy = top + capH + r - 3
  const H = cy + r + 4
  const cx = W / 2
  const [c, ctx] = layer(W, H, sc)
  const [bc, bx] = layer(W, H, sc)
  ballBody(bx, cx, cy, r, [
    [0, '#fffdf6'],
    [0.25, '#f6e7bd'],
    [0.55, '#d9b86c'],
    [0.82, '#a07733'],
    [1, '#5f4316'],
  ])
  bx.save()
  bx.beginPath()
  bx.arc(cx, cy, r, 0, TAU)
  bx.clip()
  // the dark band of the room reflected across the middle
  const band = bx.createLinearGradient(0, cy - r * 0.1, 0, cy + r * 0.45)
  band.addColorStop(0, 'rgba(70,45,10,0)')
  band.addColorStop(0.3, 'rgba(70,45,10,0.85)')
  band.addColorStop(0.7, 'rgba(110,75,20,0.7)')
  band.addColorStop(1, 'rgba(110,75,20,0)')
  bx.fillStyle = band
  bx.beginPath()
  bx.moveTo(cx - r, cy - r * 0.02)
  bx.quadraticCurveTo(cx, cy + r * 0.32, cx + r, cy - r * 0.08)
  bx.lineTo(cx + r, cy + r * 0.2)
  bx.quadraticCurveTo(cx, cy + r * 0.62, cx - r, cy + r * 0.26)
  bx.closePath()
  bx.fill()
  // bright gold reflections in the band
  bx.fillStyle = 'rgba(255,214,120,0.75)'
  bx.beginPath()
  bx.ellipse(cx - r * 0.42, cy + r * 0.2, r * 0.2, r * 0.07, 0.25, 0, TAU)
  bx.fill()
  bx.beginPath()
  bx.ellipse(cx + r * 0.3, cy + r * 0.24, r * 0.14, r * 0.05, -0.2, 0, TAU)
  bx.fill()
  // window reflections
  bx.fillStyle = 'rgba(255,255,255,0.85)'
  bx.beginPath()
  bx.ellipse(cx - r * 0.36, cy - r * 0.48, r * 0.24, r * 0.13, -0.55, 0, TAU)
  bx.fill()
  bx.fillStyle = 'rgba(255,255,255,0.55)'
  bx.beginPath()
  bx.ellipse(cx + r * 0.35, cy - r * 0.55, r * 0.12, r * 0.07, 0.5, 0, TAU)
  bx.fill()
  bx.restore()
  // frost of fine glitter
  bx.save()
  bx.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < r * r * 1.1; i++) {
    const a = rand() * TAU
    const d = Math.sqrt(rand()) * r
    bx.fillStyle = rand() < 0.6 ? 'rgba(255,255,255,0.9)' : 'rgba(255,220,130,0.9)'
    bx.globalAlpha = 0.35 + rand() * 0.6
    bx.beginPath()
    bx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.3 + rand() * 0.55, 0, TAU)
    bx.fill()
  }
  bx.restore()
  ballLight(bx, cx, cy, r, { spec: 0.5, gloss: 1 })
  ctx.drawImage(bc, 0, 0, W, H)
  const hook = drawCap(ctx, cx, top, r * 0.5, capH)
  return { cv: c, w: W, h: H, hx: cx, hy: hook, cx, cy, r, rope: 'thread', glints: glintsInBall(rand, cx, cy, r, 6) }
}

function spriteStar(sc, R) {
  const rand = rng(43)
  const capH = R * 0.24
  const W = R * 2 + 10
  const top = capH * 0.9 + 4
  const cx = W / 2
  const cy = top + capH + R - 2
  const H = cy + R + 6
  const [c, ctx] = layer(W, H, sc)
  const Ri = R * 0.47
  const tips = []
  const inner = []
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * TAU) / 6
    tips.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R, a])
    const b = a + Math.PI / 6
    inner.push([cx + Math.cos(b) * Ri, cy + Math.sin(b) * Ri])
  }
  const lightA = Math.atan2(-0.6, -0.45)
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
  const dark = [196, 186, 160]
  const light = [255, 254, 246]
  const [sc2, sx] = layer(W, H, sc)
  for (let k = 0; k < 6; k++) {
    const [tx, ty, a] = tips[k]
    const L = inner[(k + 5) % 6]
    const Rr = inner[k]
    for (const [p, off] of [
      [L, -0.5],
      [Rr, 0.5],
    ]) {
      const s = 0.5 + 0.5 * Math.cos(a + off - lightA)
      const col = mix(dark, light, Math.pow(s, 0.8))
      const g = sx.createLinearGradient(cx, cy, tx, ty)
      g.addColorStop(0, `rgb(${mix(col, [255, 255, 255], 0.25)})`)
      g.addColorStop(1, `rgb(${mix(col, dark, 0.2)})`)
      sx.fillStyle = g
      sx.beginPath()
      sx.moveTo(cx, cy)
      sx.lineTo(p[0], p[1])
      sx.lineTo(tx, ty)
      sx.closePath()
      sx.fill()
      sx.strokeStyle = sx.fillStyle
      sx.lineWidth = 0.5
      sx.stroke()
    }
  }
  // gold patterns: dots and tiny bursts on each facet
  sx.save()
  for (let k = 0; k < 6; k++) {
    const [tx, ty] = tips[k]
    for (const p of [inner[(k + 5) % 6], inner[k]]) {
      const fx = (cx + p[0] + tx) / 3
      const fy = (cy + p[1] + ty) / 3
      sx.strokeStyle = '#c99a32'
      sx.lineWidth = 0.55
      sx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8
        const l = i % 2 ? R * 0.05 : R * 0.08
        sx.moveTo(fx, fy)
        sx.lineTo(fx + Math.cos(a) * l, fy + Math.sin(a) * l)
      }
      sx.stroke()
      sx.fillStyle = '#c99a32'
      for (let i = 0; i < 3; i++) {
        const t = 0.25 + rand() * 0.5
        const px = cx + (tx - cx) * t + (p[0] - cx) * 0.35 * rand()
        const py = cy + (ty - cy) * t + (p[1] - cy) * 0.35 * rand()
        sx.beginPath()
        sx.arc(px, py, R * (0.018 + rand() * 0.02), 0, TAU)
        sx.fill()
      }
    }
  }
  sx.restore()
  ctx.drawImage(sc2, 0, 0, W, H)
  // gold edges and ridges, glittered
  const [gc, gx] = layer(W, H, sc)
  gx.lineJoin = 'round'
  gx.lineCap = 'round'
  gx.beginPath()
  for (let k = 0; k < 6; k++) {
    const [tx, ty] = tips[k]
    const [ix, iy] = inner[k]
    if (k === 0) gx.moveTo(tx, ty)
    else gx.lineTo(tx, ty)
    gx.lineTo(ix, iy)
  }
  gx.closePath()
  gx.lineWidth = R * 0.07
  gx.strokeStyle = '#c89a35'
  gx.stroke()
  gx.beginPath()
  for (let k = 0; k < 6; k++) {
    gx.moveTo(cx, cy)
    gx.lineTo(tips[k][0], tips[k][1])
  }
  gx.lineWidth = R * 0.035
  gx.stroke()
  gx.beginPath()
  for (let k = 0; k < 6; k++) {
    gx.moveTo(cx, cy)
    gx.lineTo(inner[k][0], inner[k][1])
  }
  gx.lineWidth = R * 0.018
  gx.globalAlpha = 0.8
  gx.stroke()
  gx.globalAlpha = 1
  gx.beginPath()
  gx.arc(cx, cy, R * 0.07, 0, TAU)
  gx.fillStyle = '#d6aa45'
  gx.fill()
  glitter(gx, rand, { x: 0, y: 0, w: W, h: H, count: W * H * 1.1, rmin: 0.25, rmax: 0.7, colors: FINE_GOLD, shade: (px, py) => 0.62 - ((px - cx) / R) * 0.2 - ((py - cy) / R) * 0.25 })
  ctx.drawImage(gc, 0, 0, W, H)
  const hook = drawCap(ctx, cx, top, R * 0.26, capH)
  const glints = tips.map(([x, y]) => ({ x: x + (cx - x) * 0.06, y: y + (cy - y) * 0.06, s: R * 0.09 }))
  glints.push({ x: cx, y: cy, s: R * 0.12 })
  return { cv: c, w: W, h: H, hx: cx, hy: hook, cx, cy, r: R * 0.78, rope: 'thread', flat: true, glints: decorate(glints, rand) }
}

function spriteFlake(sc, R) {
  const rand = rng(57)
  const capH = R * 0.22
  const W = R * 2 + 10
  const top = capH * 0.9 + 4
  const cx = W / 2
  const cy = top + capH + R * 0.93
  const H = cy + R + 6
  const [c, ctx] = layer(W, H, sc)
  const [fc, fx] = layer(W, H, sc)
  const path = () => {
    fx.beginPath()
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * TAU) / 6
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const P = (d, off) => [cx + ca * d - sa * off, cy + sa * d + ca * off]
      fx.moveTo(...P(R * 0.12, 0))
      fx.lineTo(...P(R * 0.84, 0))
      for (const [d, l] of [
        [0.5, 0.3],
        [0.72, 0.2],
      ]) {
        fx.moveTo(...P(R * d, 0))
        fx.lineTo(...P(R * (d + l * 0.72), R * l * 0.72))
        fx.moveTo(...P(R * d, 0))
        fx.lineTo(...P(R * (d + l * 0.72), -R * l * 0.72))
      }
      // the inner hexagon
      const b = a + TAU / 6
      fx.moveTo(...P(R * 0.4, 0))
      fx.lineTo(cx + Math.cos(b) * R * 0.4, cy + Math.sin(b) * R * 0.4)
    }
  }
  fx.lineCap = 'round'
  fx.lineJoin = 'round'
  const T = R * 0.12
  path()
  fx.lineWidth = T
  fx.strokeStyle = '#7d5716'
  fx.stroke()
  fx.lineWidth = T * 0.8
  fx.strokeStyle = '#d4a845'
  fx.stroke()
  fx.save()
  fx.translate(-T * 0.14, -T * 0.16)
  fx.lineWidth = T * 0.34
  fx.strokeStyle = 'rgba(255,240,190,0.85)'
  fx.stroke()
  fx.restore()
  // diamond tips
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * TAU) / 6
    const x = cx + Math.cos(a) * R * 0.9
    const y = cy + Math.sin(a) * R * 0.9
    fx.save()
    fx.translate(x, y)
    fx.rotate(a)
    fx.beginPath()
    fx.moveTo(-T * 0.9, 0)
    fx.lineTo(0, -T * 0.75)
    fx.lineTo(T * 0.9, 0)
    fx.lineTo(0, T * 0.75)
    fx.closePath()
    fx.fillStyle = '#d4a845'
    fx.fill()
    fx.strokeStyle = '#7d5716'
    fx.lineWidth = 0.6
    fx.stroke()
    fx.restore()
  }
  glitter(fx, rand, { x: 0, y: 0, w: W, h: H, count: W * H * 1.25, rmin: 0.25, rmax: 0.8, colors: GOLD_GLITTER, shade: (px, py) => 0.6 - ((px - cx) / R) * 0.18 - ((py - cy) / R) * 0.22 })
  ctx.drawImage(fc, 0, 0, W, H)
  // the polished star in the middle
  const Rs = R * 0.33
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * TAU) / 6 + Math.PI / 6
    for (const side of [-1, 1]) {
      const b = a + (side * Math.PI) / 6
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + Math.cos(a) * Rs, cy + Math.sin(a) * Rs)
      ctx.lineTo(cx + Math.cos(b) * Rs * 0.38, cy + Math.sin(b) * Rs * 0.38)
      ctx.closePath()
      const lit = 0.5 + 0.5 * Math.cos(a + side * 0.6 + 2.2)
      ctx.fillStyle = lit > 0.5 ? `rgb(${Math.round(230 + lit * 25)},${Math.round(190 + lit * 50)},${Math.round(90 + lit * 80)})` : `rgb(${Math.round(120 + lit * 120)},${Math.round(85 + lit * 90)},${Math.round(20 + lit * 50)})`
      ctx.fill()
    }
  }
  const hook = drawCap(ctx, cx, top, R * 0.24, capH)
  const glints = [{ x: cx, y: cy, s: R * 0.14 }]
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * TAU) / 6
    glints.push({ x: cx + Math.cos(a) * R * 0.88, y: cy + Math.sin(a) * R * 0.88, s: R * 0.07 })
  }
  return { cv: c, w: W, h: H, hx: cx, hy: hook, cx, cy, r: R * 0.8, rope: 'chain', flat: true, glints: decorate(glints, rand) }
}

function glintsInBall(rand, cx, cy, r, n) {
  const out = [{ x: cx - r * 0.46, y: cy - r * 0.5, s: r * 0.16 }]
  for (let i = 1; i < n; i++) {
    const a = rand() * TAU
    const d = Math.sqrt(rand()) * r * 0.82
    out.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, s: r * (0.07 + rand() * 0.07) })
  }
  return decorate(out, rand)
}

const decorate = (gl, rand) => gl.map((g) => ({ ...g, sp: 0.6 + rand() * 1.4, ph: rand() * TAU }))

/** A four-pointed glint, drawn additively. */
function glintSprite(sc) {
  const S = 32
  const [c, ctx] = layer(S, S, sc)
  const m = S / 2
  const g = ctx.createRadialGradient(m, m, 0, m, m, m * 0.35)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,245,210,0.6)')
  g.addColorStop(1, 'rgba(255,230,160,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  for (const [w, h] of [
    [m, 0.9],
    [0.9, m],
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

// ───────────── layout ─────────────

// x as a share of the hero width, string length and size in px (desktop; phones scale down)
const WIDE = [
  { kind: 'glitter', x: 0.055, len: 62, size: 30 },
  { kind: 'star', x: 0.135, len: 138, size: 33 },
  { kind: 'red', x: 0.205, len: 48, size: 24 },
  { kind: 'flake', x: 0.795, len: 52, size: 35 },
  { kind: 'green', x: 0.87, len: 128, size: 22 },
  { kind: 'mirror', x: 0.945, len: 74, size: 26 },
]
// phones: the heading is set to the left, so they all hang on the right
const NARROW = [
  { kind: 'red', x: 0.6, len: 22, size: 12 },
  { kind: 'glitter', x: 0.72, len: 30, size: 15 },
  { kind: 'flake', x: 0.83, len: 70, size: 17 },
  { kind: 'mirror', x: 0.93, len: 26, size: 12 },
]

function makeSprite(kind, size, sc) {
  switch (kind) {
    case 'glitter':
      return spriteGlitterBall(sc, size)
    case 'star':
      return spriteStar(sc, size)
    case 'red':
      return spriteSnowBall(sc, size, [
        [0, '#ff7a68'],
        [0.25, '#e3302c'],
        [0.65, '#a5121b'],
        [1, '#4f050b'],
      ], 71)
    case 'green':
      return spriteSnowBall(sc, size, [
        [0, '#6fe59a'],
        [0.25, '#1fae55'],
        [0.65, '#0b6b2f'],
        [1, '#033316'],
      ], 83)
    case 'mirror':
      return spriteMirrorBall(sc, size)
    default:
      return spriteFlake(sc, size)
  }
}

// ───────────── sound ─────────────

const NOTES = [1568, 1760, 2093, 2349, 2637, 3136]
let audio = null
function chime(vol, pitch) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
    const t = audio.currentTime
    const f = pitch ?? NOTES[Math.floor(Math.random() * NOTES.length)]
    const out = audio.createGain()
    out.gain.value = vol
    out.connect(audio.destination)
    for (const [m, a, d] of [
      [1, 1, 1.4],
      [2.01, 0.42, 0.9],
      [3.02, 0.22, 0.55],
      [4.18, 0.16, 0.35],
      [5.43, 0.1, 0.25],
    ]) {
      const o = audio.createOscillator()
      o.frequency.value = f * m
      const g = audio.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(a, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + d)
      o.connect(g)
      g.connect(out)
      o.start(t)
      o.stop(t + d + 0.05)
    }
  } catch {
    /* no audio */
  }
}

// ───────────── the engine ─────────────

/**
 * @param {{ host: HTMLElement, canvas: HTMLCanvasElement, pad: {x:number, top:number},
 *           muted: () => boolean, isDark: () => boolean }} o
 * @returns {() => void} stop
 */
export function startOrnaments({ host, canvas, pad, muted, isDark }) {
  const ctx = canvas.getContext('2d')
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let dpr = 1
  let W = 0
  let H = 0
  let list = []
  let narrow = null
  let layoutKey = ''
  let glint = null
  const N = 9 // rope segments

  function build() {
    const hr = host.getBoundingClientRect()
    W = hr.width + pad.x * 2
    H = Math.min(hr.height + pad.top + 40, 760)
    dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    canvas.style.height = `${H}px`
    const nar = hr.width < 640
    // a smaller hero gets smaller ornaments on shorter strings
    const scale = nar ? 1 : Math.round(Math.max(0.75, Math.min(1, hr.width / 1150)) * 20) / 20
    const key = `${nar}:${scale}`
    if (key !== layoutKey) {
      layoutKey = key
      narrow = nar
      const sc = Math.min(3, dpr * 1.4)
      glint = glintSprite(sc)
      const defs = nar ? NARROW : WIDE
      list = defs.map((d0, i) => {
        const d = { ...d0, len: d0.len * scale, size: d0.size * scale }
        const sp = makeSprite(d.kind, d.size, sc)
        const ax = pad.x + d.x * hr.width
        const ay = pad.top
        // they drop in one by one, from above the edge
        const o = {
          ...d,
          sp,
          ax,
          ay,
          x: ax,
          y: ay - 30,
          vx: (Math.random() - 0.5) * 60,
          vy: 0,
          theta: 0,
          phi: 0,
          dphi: 0,
          wake: performance.now() + 250 + i * 170,
          hover: 0,
          pts: [],
          k: 60000 / d.len,
          phase: Math.random() * TAU,
        }
        for (let j = 0; j <= N; j++) o.pts.push({ x: ax, y: ay, px: ax, py: ay })
        return o
      })
    } else {
      const defs = nar ? NARROW : WIDE
      list.forEach((o, i) => {
        const nx = pad.x + defs[i].x * hr.width
        const shift = nx - o.ax
        o.ax = nx
        o.x += shift
        for (const q of o.pts) {
          q.x += shift
          q.px += shift
        }
      })
    }
  }

  // ── pointer ──
  let drag = null
  let pointer = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0 }
  let lastActive = performance.now()

  const local = (e) => {
    const r = canvas.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const centre = (o) => {
    const dx = o.sp.cx - o.sp.hx
    const dy = o.sp.cy - o.sp.hy
    const c = Math.cos(o.theta)
    const s = Math.sin(o.theta)
    return [o.x + dx * c - dy * s, o.y + dx * s + dy * c]
  }
  const hit = (x, y) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i]
      if (performance.now() < o.wake) continue
      const [cx, cy] = centre(o)
      const reach = o.sp.r * 1.15 + 6
      if ((x - cx) ** 2 + (y - cy) ** 2 < reach * reach) return o
      if ((x - o.x) ** 2 + (y - o.y) ** 2 < 16 * 16) return o
    }
    return null
  }

  const onDown = (e) => {
    if (e.button > 0) return
    const [x, y] = local(e)
    const o = hit(x, y)
    if (!o) return
    e.preventDefault()
    e.stopPropagation()
    drag = { o, id: e.pointerId, dx: x - o.x, dy: y - o.y, x0: x, y0: y, tx: x - (x - o.x), ty: y - (y - o.y), moved: false, t: performance.now() }
    host.classList.add('orn-grabbing')
    lastActive = performance.now()
  }
  const onMove = (e) => {
    const [x, y] = local(e)
    const now = performance.now()
    const dt = Math.max(8, now - pointer.t) / 1000
    pointer = { x, y, vx: (x - pointer.x) / dt, vy: (y - pointer.y) / dt, t: now }
    if (drag && e.pointerId === drag.id) {
      drag.tx = x - drag.dx
      drag.ty = y - drag.dy
      if (Math.hypot(x - drag.x0, y - drag.y0) > 5) drag.moved = true
      lastActive = now
      return
    }
    const o = hit(x, y)
    host.classList.toggle('orn-grab', !!o)
    // brushing past an ornament sets it swinging
    if (o && now - o.hover > 120 && Math.abs(pointer.vx) < 4000) {
      o.hover = now
      o.vx += Math.max(-500, Math.min(500, pointer.vx * 0.18))
      o.vy += Math.max(-300, Math.min(300, pointer.vy * 0.1))
      if (o.flat) o.dphi += Math.max(-6, Math.min(6, pointer.vx * 0.004))
      lastActive = now
    }
  }
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const o = drag.o
    if (!drag.moved) {
      // a tap: a ring and a swing
      const dir = Math.random() < 0.5 ? -1 : 1
      o.vx += dir * (380 + Math.random() * 200)
      o.vy -= 120
      if (o.flat) o.dphi += dir * 14
      if (!muted()) chime(0.09)
    } else if (o.flat) {
      o.dphi += Math.max(-18, Math.min(18, o.vx * 0.012))
    }
    // the press may sit over a button: don't let it click
    if (drag.moved) {
      const block = (ev) => {
        ev.stopPropagation()
        ev.preventDefault()
      }
      window.addEventListener('click', block, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', block, { capture: true }), 60)
    }
    drag = null
    host.classList.remove('orn-grabbing')
    lastActive = performance.now()
  }
  const onTouch = (e) => {
    const t = e.touches[0]
    if (!t) return
    const [x, y] = local(t)
    if (hit(x, y)) e.preventDefault()
  }
  const onClickCapture = (e) => {
    // a tap on an ornament must not click what lies beneath it
    const [x, y] = local(e)
    if (hit(x, y)) {
      e.stopPropagation()
      e.preventDefault()
    }
  }

  window.addEventListener('pointerdown', onDown, { capture: true })
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerup', onUp, { capture: true })
  window.addEventListener('pointercancel', onUp, { capture: true })
  window.addEventListener('touchstart', onTouch, { passive: false, capture: true })
  window.addEventListener('click', onClickCapture, { capture: true })

  // ── physics ──
  const clinked = new Map()
  function step(dt, t) {
    for (const o of list) {
      if (t < o.wake) continue
      let ax = reduce ? 0 : Math.sin(t / 1000 * 0.8 + o.phase) * 14 + Math.sin(t / 1000 * 1.9 + o.phase * 2) * 6
      let ay = G
      const dx = o.x - o.ax
      const dy = o.y - o.ay
      const d = Math.hypot(dx, dy) || 1e-6
      const ux = dx / d
      const uy = dy / d
      if (d > o.len) {
        const f = o.k * (d - o.len)
        ax -= ux * f
        ay -= uy * f
        // the cord eats its own bounce
        const vr = o.vx * ux + o.vy * uy
        ax -= ux * vr * 7
        ay -= uy * vr * 7
      }
      if (drag?.o === o) {
        let tx = drag.tx
        let ty = drag.ty
        // it can be pulled only so far
        const maxd = o.len * 1.9 + 50
        const tdx = tx - o.ax
        const tdy = ty - o.ay
        const td = Math.hypot(tdx, tdy)
        if (td > maxd) {
          tx = o.ax + (tdx / td) * maxd
          ty = o.ay + (tdy / td) * maxd
        }
        ty = Math.min(ty, H - o.sp.h)
        ax = (tx - o.x) * 900 - o.vx * 50
        ay = (ty - o.y) * 900 - o.vy * 50
      }
      o.vx = (o.vx + ax * dt) * 0.9986
      o.vy = (o.vy + ay * dt) * 0.9986
      const sp = Math.hypot(o.vx, o.vy)
      if (sp > 4000) {
        o.vx *= 4000 / sp
        o.vy *= 4000 / sp
      }
      o.x += o.vx * dt
      o.y += o.vy * dt
      // spin (stars and flakes turn about their string)
      o.phi += o.dphi * dt
      o.dphi *= 0.995
      o.dphi += -Math.sin(o.phi) * 3 * dt * (Math.abs(o.dphi) < 1.2 ? 1 : 0.2)
    }
    // ornaments knock into each other
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (t < a.wake) continue
      const [ax, ay] = centre(a)
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (t < b.wake) continue
        const [bx, by] = centre(b)
        const rr = a.sp.r * 0.95 + b.sp.r * 0.95
        const dx = bx - ax
        const dy = by - ay
        const d2 = dx * dx + dy * dy
        if (d2 >= rr * rr || d2 < 1e-4) continue
        const d = Math.sqrt(d2)
        const nx = dx / d
        const ny = dy / d
        const push = (rr - d) / 2
        const da = drag?.o === a
        const db = drag?.o === b
        if (!da) {
          a.x -= nx * push * (db ? 2 : 1)
          a.y -= ny * push * (db ? 2 : 1)
        }
        if (!db) {
          b.x += nx * push * (da ? 2 : 1)
          b.y += ny * push * (da ? 2 : 1)
        }
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
        if (vn < 0) {
          const jn = (-(1 + 0.6) * vn) / 2
          if (!da) {
            a.vx -= jn * nx
            a.vy -= jn * ny
          }
          if (!db) {
            b.vx += jn * nx
            b.vy += jn * ny
          }
          if (a.flat) a.dphi += vn * 0.01
          if (b.flat) b.dphi -= vn * 0.01
          const key = i * 16 + j
          if (-vn > 110 && t - (clinked.get(key) || 0) > 90 && !muted()) {
            clinked.set(key, t)
            chime(Math.min(0.12, 0.025 + -vn / 9000))
          }
        }
      }
    }
  }

  function rope(o, dt) {
    const p = o.pts
    p[0].x = o.ax
    p[0].y = o.ay
    p[N].x = o.x
    p[N].y = o.y
    for (let j = 1; j < N; j++) {
      const q = p[j]
      const vx = (q.x - q.px) * 0.96
      const vy = (q.y - q.py) * 0.96
      q.px = q.x
      q.py = q.y
      q.x += vx
      q.y += vy + G * 0.5 * dt * dt
    }
    const L = o.len / N
    for (let it = 0; it < 10; it++) {
      for (let j = 0; j < N; j++) {
        const a = p[j]
        const b = p[j + 1]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 1e-6
        if (d <= L) continue
        const diff = (d - L) / d
        const wa = j === 0 ? 0 : 1
        const wb = j + 1 === N ? 0 : 1
        const w = wa + wb
        if (!w) continue
        a.x += dx * diff * (wa / w)
        a.y += dy * diff * (wa / w)
        b.x -= dx * diff * (wb / w)
        b.y -= dy * diff * (wb / w)
      }
    }
    // the ornament hangs along the end of its string
    const dx = o.x - o.ax
    const dy = o.y - o.ay
    const taut = Math.hypot(dx, dy) / o.len
    const last = p[N - 2]
    let ex = o.x - last.x
    let ey = o.y - last.y
    const el = Math.hypot(ex, ey) || 1
    const m = Math.max(0, Math.min(1, (taut - 0.75) / 0.2))
    ex = (ex / el) * m
    ey = (ey / el) * m + (1 - m)
    const target = Math.atan2(-ex, ey)
    let diff = target - o.theta
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    o.theta += diff * 0.3
  }

  // ── drawing ──
  function drawRope(o) {
    const p = o.pts
    ctx.beginPath()
    ctx.moveTo(p[0].x, p[0].y)
    for (let j = 1; j < N; j++) {
      const mx = (p[j].x + p[j + 1].x) / 2
      const my = (p[j].y + p[j + 1].y) / 2
      ctx.quadraticCurveTo(p[j].x, p[j].y, mx, my)
    }
    ctx.lineTo(p[N].x, p[N].y)
    ctx.lineCap = 'round'
    if (o.sp.rope === 'ribbon') {
      ctx.setLineDash([])
      ctx.lineWidth = narrow ? 3 : 4.2
      ctx.strokeStyle = '#b9862e'
      ctx.stroke()
      ctx.lineWidth = narrow ? 1.6 : 2.4
      ctx.strokeStyle = '#eccb77'
      ctx.stroke()
      ctx.setLineDash([0.1, 3.2])
      ctx.lineWidth = 1.2
      ctx.strokeStyle = 'rgba(255,250,225,0.9)'
      ctx.stroke()
      ctx.setLineDash([])
    } else if (o.sp.rope === 'chain') {
      ctx.lineWidth = 1.9
      ctx.setLineDash([1.6, 1.3])
      ctx.strokeStyle = '#a67b26'
      ctx.stroke()
      ctx.lineWidth = 0.8
      ctx.strokeStyle = '#ffe9a6'
      ctx.stroke()
      ctx.setLineDash([])
    } else {
      ctx.lineWidth = 1.15
      ctx.strokeStyle = isDark() ? '#d7b25a' : '#b48a32'
      ctx.stroke()
      ctx.lineWidth = 0.5
      ctx.strokeStyle = 'rgba(255,243,200,0.8)'
      ctx.stroke()
    }
    // the little gold pin it hangs from
    const g = ctx.createRadialGradient(o.ax - 1, o.ay - 1, 0, o.ax, o.ay, 3.4)
    g.addColorStop(0, '#fff6d0')
    g.addColorStop(0.5, '#d9ad4a')
    g.addColorStop(1, '#7c5815')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(o.ax, o.ay, narrow ? 2.4 : 3.2, 0, TAU)
    ctx.fill()
  }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    const dark = isDark()
    // soft shadows on the hero
    for (const o of list) {
      if (t < o.wake) continue
      const [cx, cy] = centre(o)
      const r = o.sp.r * (o.flat ? 0.9 : 1.05)
      const sx = cx + 7
      const sy = cy + 12
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 1.25)
      g.addColorStop(0, dark ? 'rgba(0,0,0,0.38)' : 'rgba(60,40,10,0.16)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(sx - r * 1.3, sy - r * 1.3, r * 2.6, r * 2.6)
    }
    for (const o of list) if (t >= o.wake) drawRope(o)
    for (const o of list) {
      if (t < o.wake) continue
      const s = o.sp
      ctx.save()
      ctx.translate(o.x, o.y)
      ctx.rotate(o.theta)
      if (s.flat) {
        const c = Math.cos(o.phi)
        ctx.scale(Math.sign(c || 1) * Math.max(0.06, Math.abs(c)), 1)
      }
      ctx.drawImage(s.cv, -s.hx, -s.hy, s.w, s.h)
      // glints
      ctx.globalCompositeOperation = 'lighter'
      const tt = t / 1000
      for (const gl of s.glints) {
        const a = Math.pow(Math.max(0, Math.sin(tt * gl.sp + gl.ph)), 14)
        if (a < 0.03) continue
        const size = gl.s * (2.2 + a * 2.8)
        ctx.globalAlpha = a
        ctx.drawImage(glint, gl.x - s.hx - size / 2, gl.y - s.hy - size / 2, size, size)
      }
      ctx.restore()
    }
  }

  // ── loop ──
  let raf = 0
  let last = performance.now()
  let acc = 0
  let visible = true
  let frame = 0
  function loop(now) {
    raf = requestAnimationFrame(loop)
    if (!visible || document.hidden) {
      last = now
      return
    }
    const calm = !drag && now - lastActive > 2500 && list.every((o) => Math.abs(o.vx) + Math.abs(o.vy) < 40 && Math.abs(o.dphi) < 0.3)
    if (calm && ++frame % 2) return
    acc += Math.min(0.05, (now - last) / 1000)
    last = now
    while (acc >= STEP) {
      step(STEP, now)
      acc -= STEP
    }
    for (const o of list) if (now >= o.wake) rope(o, STEP * 2)
    draw(now)
  }

  const ro = new ResizeObserver(() => build())
  ro.observe(host)
  const io = new IntersectionObserver((es) => {
    visible = es[0].isIntersecting
  })
  io.observe(host)
  build()
  raf = requestAnimationFrame(loop)

  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    io.disconnect()
    window.removeEventListener('pointerdown', onDown, { capture: true })
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp, { capture: true })
    window.removeEventListener('pointercancel', onUp, { capture: true })
    window.removeEventListener('touchstart', onTouch, { capture: true })
    window.removeEventListener('click', onClickCapture, { capture: true })
    host.classList.remove('orn-grab', 'orn-grabbing')
  }
}
