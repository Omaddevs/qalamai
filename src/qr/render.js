// Draws a QR code as one SVG: module shapes, finder "eyes", gradients, a frame with a caption and
// a logo in the middle. Vector all the way, so the same SVG gives a crisp PNG at any size.
import { encodeQr } from '../../shared/qr.js'

const QUIET = 4 // modules of empty margin around the code (the standard asks for 4)

/* ───────── the QalamAI mark (public/favicon.svg) ───────── */
const qalamMark = (id) =>
  `<defs><linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#eceef2"/></linearGradient><linearGradient id="${id}n" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="#2c2d31"/><stop offset="1" stop-color="#0b0b0d"/></linearGradient></defs>` +
  `<rect width="64" height="64" rx="16" fill="url(#${id}t)"/><g transform="translate(19.5 6) scale(.145)"><path d="M30 12C80 2 140 0 170 6c16 4 20 16 19 34l3 110c0 50-32 130-64 190-4 8-12 8-16 0C80 280 30 220 12 160 2 120 0 70 4 40 7 22 16 15 30 12z" fill="url(#${id}n)" stroke="#5f6168" stroke-width="7" stroke-linejoin="round"/><path d="M26 72C24 44 44 24 78 20" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="11" stroke-linecap="round"/><path d="M40 152q20-24 40 0M114 142q20-24 40 0" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round"/><circle cx="108" cy="230" r="10" fill="#6b6e75"/><path d="M111 250l6 76" stroke="#6b6e75" stroke-width="6" stroke-linecap="round"/></g>`

/* ───────── designs ───────── */
// fill: a colour or { stops: [..], angle } (linear) / { stops, radial: true }
// dots: square · rounded · dot · liquid · diamond · vbar · hbar · tiny · star
// eye: square · rounded · circle · leaf · soft   pupil: square · rounded · circle · diamond · leaf
// frame: none · card · badge · scan
export const DESIGNS = [
  { id: 'qalam', fg: '#0b0b0d', bg: '#ffffff', dots: 'liquid', eye: 'leaf', pupil: 'leaf', eyeColor: '#0b0b0d', pupilColor: '#8db310', frame: 'card', frameColor: '#0b0b0d', captionColor: '#c6f432' },
  { id: 'classic', fg: '#000000', bg: '#ffffff', dots: 'square', eye: 'square', pupil: 'square', frame: 'none' },
  { id: 'ocean', fg: { stops: ['#0ea5e9', '#4f46e5'], angle: 45 }, bg: '#ffffff', dots: 'dot', eye: 'circle', pupil: 'circle', eyeColor: '#1e3a8a', pupilColor: '#0ea5e9', frame: 'badge', frameColor: '#2563eb', captionColor: '#ffffff' },
  { id: 'sunset', fg: { stops: ['#f97316', '#db2777'], angle: 135 }, bg: '#fff7ed', dots: 'rounded', eye: 'leaf', pupil: 'circle', eyeColor: '#c2410c', pupilColor: '#be185d', frame: 'card', frameColor: { stops: ['#f97316', '#db2777'], angle: 90 }, captionColor: '#ffffff' },
  { id: 'neon', fg: { stops: ['#22d3ee', '#a855f7'], angle: 45 }, bg: '#0b0b17', dots: 'dot', eye: 'rounded', pupil: 'rounded', eyeColor: '#22d3ee', pupilColor: '#e879f9', glow: true, frame: 'scan', frameColor: '#22d3ee', captionColor: '#22d3ee' },
  { id: 'gold', fg: { stops: ['#fde68a', '#d97706', '#fbbf24'], angle: 45 }, bg: '#111317', dots: 'diamond', eye: 'soft', pupil: 'diamond', eyeColor: '#fbbf24', pupilColor: '#fde68a', frame: 'card', frameColor: { stops: ['#fde68a', '#b45309'], angle: 90 }, captionColor: '#111317' },
  { id: 'forest', fg: { stops: ['#065f46', '#16a34a'], angle: 90 }, bg: '#f0fdf4', dots: 'vbar', eye: 'rounded', pupil: 'circle', eyeColor: '#064e3b', pupilColor: '#16a34a', frame: 'none' },
  { id: 'candy', fg: ['#db2777', '#7c3aed', '#2563eb', '#0891b2', '#ea580c'], bg: '#fff5fa', dots: 'dot', eye: 'circle', pupil: 'circle', eyeColor: '#7c3aed', pupilColor: '#db2777', frame: 'badge', frameColor: '#db2777', captionColor: '#ffffff' },
  { id: 'matrix', fg: '#22c55e', bg: '#03120a', dots: 'tiny', eye: 'square', pupil: 'square', eyeColor: '#4ade80', pupilColor: '#bbf7d0', glow: true, frame: 'scan', frameColor: '#22c55e', captionColor: '#4ade80' },
  { id: 'royal', fg: { stops: ['#7c3aed', '#3b0764'], radial: true }, bg: '#faf5ff', dots: 'liquid', eye: 'soft', pupil: 'rounded', eyeColor: '#4c1d95', pupilColor: '#8db310', frame: 'card', frameColor: '#4c1d95', captionColor: '#c6f432' },
  { id: 'minimal', fg: '#111111', bg: '#ffffff', dots: 'tiny', eye: 'rounded', pupil: 'circle', frame: 'none' },
  { id: 'aurora', fg: { stops: ['#0f766e', '#7c3aed', '#db2777'], angle: 135 }, bg: '#ffffff', dots: 'liquid', eye: 'circle', pupil: 'circle', frame: 'scan', frameColor: '#7c3aed', captionColor: '#7c3aed' },
  { id: 'ink', fg: '#1e293b', bg: '#f8fafc', dots: 'hbar', eye: 'rounded', pupil: 'rounded', eyeColor: '#0f172a', pupilColor: '#e11d48', frame: 'badge', frameColor: '#0f172a', captionColor: '#ffffff' },
  { id: 'starry', fg: { stops: ['#1d4ed8', '#9333ea'], angle: 45 }, bg: '#ffffff', dots: 'star', eye: 'circle', pupil: 'diamond', eyeColor: '#1e1b4b', pupilColor: '#9333ea', frame: 'none' },
  { id: 'coral', fg: '#be123c', bg: '#fff1f2', dots: 'rounded', eye: 'soft', pupil: 'leaf', eyeColor: '#881337', pupilColor: '#f43f5e', frame: 'card', frameColor: '#be123c', captionColor: '#ffffff' },
  { id: 'lime', fg: '#0b0b0d', bg: '#c6f432', dots: 'dot', eye: 'circle', pupil: 'circle', frame: 'scan', frameColor: '#0b0b0d', captionColor: '#0b0b0d' },
]

export const DOT_STYLES = ['square', 'rounded', 'dot', 'liquid', 'diamond', 'vbar', 'hbar', 'tiny', 'star']
export const EYE_STYLES = ['square', 'rounded', 'soft', 'circle', 'leaf']
export const PUPIL_STYLES = ['square', 'rounded', 'circle', 'diamond', 'leaf']
export const FRAMES = ['none', 'card', 'badge', 'scan']

/* ───────── shape helpers (all in module units) ───────── */
const f = (n) => +n.toFixed(3)

/** A rectangle with its own radius per corner: tl, tr, br, bl. */
function rrect(x, y, w, h, [tl, tr, br, bl]) {
  return `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}${tr ? `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}` : ''}V${f(y + h - br)}${br ? `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}` : ''}H${f(x + bl)}${bl ? `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}` : ''}V${f(y + tl)}${tl ? `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}` : ''}Z`
}
const circle = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`
const diamond = (cx, cy, r) => `M${f(cx)} ${f(cy - r)}L${f(cx + r)} ${f(cy)}L${f(cx)} ${f(cy + r)}L${f(cx - r)} ${f(cy)}Z`
function star(cx, cy, r) {
  let d = ''
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i - Math.PI / 2
    const rr = i % 2 ? r * 0.5 : r
    d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * rr)} ${f(cy + Math.sin(a) * rr)}`
  }
  return d + 'Z'
}

/** Rounded corners of a leaf: the corner facing out and the one opposite (corner = 0 TL, 1 TR, 2 BL eye). */
const leaf = (corner, r) => (corner === 0 ? [r, 0, r, 0] : [0, r, 0, r])

/** The 7×7 outer ring of a finder: its shape with a 5×5 hole (drawn with fill-rule evenodd). */
function eyeRing(x, y, style, corner) {
  switch (style) {
    case 'circle':
      return circle(x + 3.5, y + 3.5, 3.5) + circle(x + 3.5, y + 3.5, 2.5)
    case 'rounded':
      return rrect(x, y, 7, 7, Array(4).fill(2.2)) + rrect(x + 1, y + 1, 5, 5, Array(4).fill(1.4))
    case 'soft':
      return rrect(x, y, 7, 7, Array(4).fill(1.5)) + rrect(x + 1, y + 1, 5, 5, Array(4).fill(0.8))
    case 'leaf':
      return rrect(x, y, 7, 7, leaf(corner, 3.2)) + rrect(x + 1, y + 1, 5, 5, leaf(corner, 2.2))
    default:
      return rrect(x, y, 7, 7, [0, 0, 0, 0]) + rrect(x + 1, y + 1, 5, 5, [0, 0, 0, 0])
  }
}

function eyePupil(x, y, style, corner) {
  const cx = x + 3.5, cy = y + 3.5
  switch (style) {
    case 'circle':
      return circle(cx, cy, 1.5)
    case 'rounded':
      return rrect(x + 2, y + 2, 3, 3, Array(4).fill(0.9))
    case 'diamond':
      return diamond(cx, cy, 1.9)
    case 'leaf':
      return rrect(x + 2, y + 2, 3, 3, leaf(corner, 1.35))
    default:
      return rrect(x + 2, y + 2, 3, 3, [0, 0, 0, 0])
  }
}

/** Path for the data modules (finders and the logo hole left out). */
function modulesPath(qr, style, skip) {
  const { size, modules } = qr
  const on = (x, y) => x >= 0 && y >= 0 && x < size && y < size && modules[y][x] && !skip(x, y)
  let d = ''
  const done = new Set()
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!on(x, y)) continue
      const X = x + QUIET, Y = y + QUIET
      switch (style) {
        case 'dot':
          d += circle(X + 0.5, Y + 0.5, 0.46)
          break
        case 'tiny':
          d += rrect(X + 0.14, Y + 0.14, 0.72, 0.72, Array(4).fill(0.12))
          break
        case 'rounded':
          d += rrect(X + 0.04, Y + 0.04, 0.92, 0.92, Array(4).fill(0.3))
          break
        case 'diamond':
          d += diamond(X + 0.5, Y + 0.5, 0.6)
          break
        case 'star':
          d += star(X + 0.5, Y + 0.5, 0.62)
          break
        case 'liquid': {
          const n = on(x, y - 1), s = on(x, y + 1), w = on(x - 1, y), e = on(x + 1, y)
          const r = 0.5
          d += rrect(X, Y, 1, 1, [!n && !w ? r : 0, !n && !e ? r : 0, !s && !e ? r : 0, !s && !w ? r : 0])
          break
        }
        case 'vbar':
        case 'hbar': {
          if (done.has(y * size + x)) break
          const vert = style === 'vbar'
          let len = 1
          while (vert ? on(x, y + len) : on(x + len, y)) {
            done.add(vert ? (y + len) * size + x : y * size + x + len)
            len++
          }
          const pad = 0.1
          d += vert
            ? rrect(X + pad, Y + pad, 1 - 2 * pad, len - 2 * pad, Array(4).fill(0.4))
            : rrect(X + pad, Y + pad, len - 2 * pad, 1 - 2 * pad, Array(4).fill(0.4))
          break
        }
        default:
          d += `M${X} ${Y}h1v1h-1Z`
      }
    }
  return d
}

/* ───────── paint (colours and gradients) ───────── */
function paint(fill, id, box) {
  if (typeof fill === 'string') return { def: '', ref: fill }
  if (Array.isArray(fill)) return { def: '', ref: fill[0] } // per-module palette handled by the caller
  const stops = fill.stops.map((c, i) => `<stop offset="${f(i / (fill.stops.length - 1))}" stop-color="${c}"/>`).join('')
  if (fill.radial) {
    return { def: `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(box.x + box.w / 2)}" cy="${f(box.y + box.h / 2)}" r="${f(box.w * 0.62)}">${stops}</radialGradient>`, ref: `url(#${id})` }
  }
  const a = ((fill.angle ?? 45) * Math.PI) / 180
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const dx = (Math.cos(a) * box.w) / 2, dy = (Math.sin(a) * box.h) / 2
  return { def: `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(cx - dx)}" y1="${f(cy - dy)}" x2="${f(cx + dx)}" y2="${f(cy + dy)}">${stops}</linearGradient>`, ref: `url(#${id})` }
}
/** A plain colour that stands for a fill (for text, the logo plate…). */
export const solidOf = (fill) => (typeof fill === 'string' ? fill : Array.isArray(fill) ? fill[0] : fill.stops[0])

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/**
 * The finished SVG.
 * @param {string} text — what the code holds
 * @param {object} o — a design (see DESIGNS) plus: logo ('qalam' | 'none' | data URL), caption
 */
export function renderQr(text, o) {
  const logo = o.logo ?? 'qalam'
  const qr = encodeQr(text || ' ', { level: logo === 'none' ? 'Q' : 'H' })
  const { size } = qr
  const uid = `q${Math.random().toString(36).slice(2, 7)}`

  // the logo hole: about a fifth of the code's width, kept odd so it sits in the middle
  let hole = 0
  if (logo !== 'none') {
    hole = Math.round(size * 0.22)
    if (hole % 2 === 0) hole++
  }
  const h0 = (size - hole) / 2
  const inHole = (x, y) => hole > 0 && x >= h0 - 0.5 && x < h0 + hole + 0.5 && y >= h0 - 0.5 && y < h0 + hole + 0.5
  const skip = (x, y) => qr.isFinder(x, y) || inHole(x, y)

  const full = size + QUIET * 2
  const box = { x: QUIET, y: QUIET, w: size, h: size }
  const defs = []
  const fg = paint(o.fg, `${uid}fg`, box)
  defs.push(fg.def)

  let body = ''
  const glow = o.glow ? ` filter="url(#${uid}glow)"` : ''
  if (o.glow) defs.push(`<filter id="${uid}glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.35" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`)

  // data modules
  if (Array.isArray(o.fg)) {
    // a palette: modules take colours by position so neighbours differ
    const groups = o.fg.map(() => '')
    const per = o.fg.length
    for (let i = 0; i < per; i++) {
      groups[i] = modulesPath(qr, o.dots, (x, y) => skip(x, y) || (x * 7 + y * 3) % per !== i)
    }
    body += `<g${glow}>${groups.map((d, i) => `<path d="${d}" fill="${o.fg[i]}"/>`).join('')}</g>`
  } else {
    body += `<path d="${modulesPath(qr, o.dots, skip)}" fill="${fg.ref}"${glow}/>`
  }

  // eyes
  const eyeFill = o.eyeColor ? paint(o.eyeColor, `${uid}eye`, box) : fg
  const pupilFill = o.pupilColor ? paint(o.pupilColor, `${uid}pup`, box) : eyeFill
  if (o.eyeColor) defs.push(eyeFill.def)
  if (o.pupilColor) defs.push(pupilFill.def)
  const corners = [[QUIET, QUIET], [QUIET + size - 7, QUIET], [QUIET, QUIET + size - 7]]
  const rings = corners.map(([x, y], i) => eyeRing(x, y, o.eye, i)).join('')
  const pupils = corners.map(([x, y], i) => eyePupil(x, y, o.pupil, i)).join('')
  body += `<path d="${rings}" fill="${Array.isArray(o.fg) && !o.eyeColor ? o.fg[0] : eyeFill.ref}" fill-rule="evenodd"${glow}/>`
  body += `<path d="${pupils}" fill="${Array.isArray(o.fg) && !o.pupilColor ? o.fg[1] : pupilFill.ref}"${glow}/>`

  // logo
  if (hole) {
    const c = QUIET + size / 2
    const s = hole - 0.6
    const bgSolid = solidOf(o.bg)
    if (logo === 'qalam') {
      body += `<svg x="${f(c - s / 2)}" y="${f(c - s / 2)}" width="${f(s)}" height="${f(s)}" viewBox="0 0 64 64">${qalamMark(uid)}</svg>`
    } else {
      // own picture on a rounded plate in the background colour
      body += `<rect x="${f(c - s / 2)}" y="${f(c - s / 2)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.24)}" fill="${bgSolid}"/>`
      const p = s * 0.84
      defs.push(`<clipPath id="${uid}clip"><rect x="${f(c - p / 2)}" y="${f(c - p / 2)}" width="${f(p)}" height="${f(p)}" rx="${f(p * 0.2)}"/></clipPath>`)
      body += `<image xlink:href="${logo}" x="${f(c - p / 2)}" y="${f(c - p / 2)}" width="${f(p)}" height="${f(p)}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${uid}clip)"/>`
    }
  }

  // background + frame
  const caption = (o.caption ?? '').trim()
  const frame = o.frame ?? 'none'
  const bgP = paint(o.bg, `${uid}bg`, { x: 0, y: 0, w: full, h: full })
  defs.push(bgP.def)
  const font = `font-family="Inter, 'SF Pro Display', 'Segoe UI', Roboto, Arial, sans-serif" font-weight="800"`
  const frameP = o.frameColor ? paint(o.frameColor, `${uid}fr`, { x: 0, y: 0, w: full + 6, h: full + 12 }) : { def: '', ref: solidOf(o.fg) }
  defs.push(frameP.def)
  const capColor = o.captionColor ?? '#ffffff'
  const capSize = Math.max(2.6, full * 0.075)
  const label = (s) => esc(s.length > 28 ? s.slice(0, 27) + '…' : s)

  let W = full, H = full, inner = ''
  const qrAt = (x, y) => `<g transform="translate(${f(x)} ${f(y)})">${body}</g>`
  if (frame === 'card') {
    const pad = 1.6
    const band = caption ? capSize * 2.1 : pad
    W = full + pad * 2
    H = full + pad + band
    inner =
      `<rect width="${f(W)}" height="${f(H)}" rx="${f(W * 0.07)}" fill="${frameP.ref}"/>` +
      `<rect x="${pad}" y="${pad}" width="${f(full)}" height="${f(full)}" rx="${f(full * 0.05)}" fill="${bgP.ref}"/>` +
      qrAt(pad, pad) +
      (caption ? `<text x="${f(W / 2)}" y="${f(full + pad + band / 2)}" dominant-baseline="central" text-anchor="middle" font-size="${f(capSize)}" ${font} letter-spacing="${f(capSize * 0.08)}" fill="${capColor}">${label(caption)}</text>` : '')
  } else if (frame === 'badge') {
    const top = caption ? capSize * 2.6 : 0
    W = full
    H = full + top
    const pw = Math.min(full - 4, caption.length * capSize * 0.68 + capSize * 2.4)
    inner =
      `<rect width="${f(W)}" height="${f(H)}" rx="${f(W * 0.06)}" fill="${bgP.ref}"/>` +
      (caption
        ? `<rect x="${f((W - pw) / 2)}" y="${f(capSize * 0.55)}" width="${f(pw)}" height="${f(capSize * 1.7)}" rx="${f(capSize * 0.85)}" fill="${frameP.ref}"/>` +
          `<path d="M${f(W / 2 - capSize * 0.5)} ${f(capSize * 2.2)}L${f(W / 2)} ${f(capSize * 2.8)}L${f(W / 2 + capSize * 0.5)} ${f(capSize * 2.2)}Z" fill="${solidOf(o.frameColor ?? o.fg)}"/>` +
          `<text x="${f(W / 2)}" y="${f(capSize * 1.4)}" dominant-baseline="central" text-anchor="middle" font-size="${f(capSize * 0.9)}" ${font} letter-spacing="${f(capSize * 0.06)}" fill="${capColor}">${label(caption)}</text>`
        : '') +
      qrAt(0, top)
  } else if (frame === 'scan') {
    // viewfinder brackets around the code, caption under it
    const pad = 2.2
    const band = caption ? capSize * 2 : 0
    W = full + pad * 2
    H = full + pad * 2 + band
    const L = full * 0.2, t = Math.max(0.9, full * 0.022), r = t * 1.6
    const x0 = pad - t * 0.2, y0 = pad - t * 0.2, x1 = pad + full + t * 0.2, y1 = pad + full + t * 0.2
    const br = (x, y, sx, sy) => `M${f(x)} ${f(y + sy * L)}V${f(y + sy * r)}Q${f(x)} ${f(y)} ${f(x + sx * r)} ${f(y)}H${f(x + sx * L)}`
    inner =
      `<rect width="${f(W)}" height="${f(H)}" rx="${f(W * 0.06)}" fill="${bgP.ref}"/>` +
      `<path d="${br(x0, y0, 1, 1)}${br(x1, y0, -1, 1)}${br(x0, y1, 1, -1)}${br(x1, y1, -1, -1)}" fill="none" stroke="${frameP.ref}" stroke-width="${f(t)}" stroke-linecap="round"/>` +
      qrAt(pad, pad) +
      (caption ? `<text x="${f(W / 2)}" y="${f(full + pad * 2 + band * 0.42)}" dominant-baseline="central" text-anchor="middle" font-size="${f(capSize * 0.95)}" ${font} letter-spacing="${f(capSize * 0.1)}" fill="${capColor}">${label(caption)}</text>` : '')
  } else {
    inner = `<rect width="${f(W)}" height="${f(H)}" fill="${bgP.ref}"/>` + qrAt(0, 0)
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${f(W)} ${f(H)}" width="${f(W * 10)}" height="${f(H * 10)}" shape-rendering="geometricPrecision"><defs>${defs.join('')}</defs>${inner}</svg>`
  return { svg, width: W, height: H, version: qr.version, modules: size }
}

/** SVG → PNG/JPEG blob at `px` pixels on the long side. */
export async function rasterize(svg, { px = 2048, type = 'image/png', quality = 0.95, width, height } = {}) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    const ratio = height / width
    const w = ratio <= 1 ? px : Math.round(px / ratio)
    const h = Math.round(w * ratio)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    if (type === 'image/jpeg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
    }
    ctx.drawImage(img, 0, 0, w, h)
    return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('raster'))), type, quality))
  } finally {
    URL.revokeObjectURL(url)
  }
}
