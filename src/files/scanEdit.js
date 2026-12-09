// Scanned pages in the PDF editor. Text is recognised in the browser (tesseract.js; the page
// never leaves the device) and an edit becomes a small picture laid over the scan: the
// changed words are lifted off the paper, the paper is filled back from its surroundings,
// and the new words are drawn in the line's own look (typeface, weight, letter height and
// width, slant, ink colour and blur). Words after the edit move along when the length changes.
import { renderSource } from './peKit.js'

const DPI_SCALE = 300 / 72 // 300 dpi
const MAX_SIDE = 4200 // longest side of the page raster, px

/** Recognition languages the editor offers (names in their own language). */
export const OCR_LANGS = [
  { id: 'uzb+rus+eng', label: 'Oʻzbek · Русский · English' },
  { id: 'uzb_cyrl+rus', label: 'Ўзбек (кирилл) · Русский' },
  { id: 'rus+eng', label: 'Русский · English' },
  { id: 'eng', label: 'English' },
  { id: 'kaz+rus', label: 'Қазақ · Русский' },
  { id: 'kir+rus', label: 'Кыргыз · Русский' },
  { id: 'tgk+rus', label: 'Тоҷикӣ · Русский' },
]

/** A sensible default for the interface language. */
export function defaultOcrLang(lang) {
  return { 'uz-cyrl': 'uzb_cyrl+rus', ru: 'rus+eng', kk: 'kaz+rus', ky: 'kir+rus', tg: 'tgk+rus', en: 'eng' }[lang] ?? 'uzb+rus+eng'
}

/* ───────── Is it a scan? ───────── */

const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]

/**
 * What a page paints, from its pdf.js operator list: the share of the page its largest picture
 * covers (rotated pictures included) and how many text-showing operators are invisible
 * (render mode 3/7 — the OCR layer scanner apps lay over the picture) or visible.
 */
export function pageMakeup(opList, OPS, vp) {
  const area = Math.max(1, vp.width * vp.height)
  const IMAGE = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObjectGroup].filter((x) => x != null))
  const TEXT = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText].filter((x) => x != null))
  let ctm = [1, 0, 0, 1, 0, 0]
  let mode = 0
  const stack = []
  let image = 0
  let invisible = 0
  let visible = 0
  opList.fnArray.forEach((fn, i) => {
    const a = opList.argsArray[i]
    if (fn === OPS.save) stack.push([ctm, mode])
    else if (fn === OPS.restore) [ctm, mode] = stack.pop() ?? [ctm, mode]
    else if (fn === OPS.transform) ctm = mul(ctm, a)
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push([ctm, mode])
      if (Array.isArray(a?.[0]) || ArrayBuffer.isView(a?.[0])) ctm = mul(ctm, [...a[0]])
    } else if (fn === OPS.paintFormXObjectEnd) [ctm, mode] = stack.pop() ?? [ctm, mode]
    else if (fn === OPS.setTextRenderingMode) mode = a?.[0] ?? 0
    else if (TEXT.has(fn)) {
      if (mode === 3 || mode === 7) invisible++
      else visible++
    } else if (IMAGE.has(fn)) image = Math.max(image, Math.min(1, Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]) / area))
  })
  return { image, invisible, visible }
}

/**
 * Decide from the makeup and the page's text runs whether to read it with OCR, and which runs
 * stay editable as PDF text: a scanner's invisible OCR layer is dropped (the picture under it
 * is what shows), visible extras such as "Scanned with CamScanner" are kept.
 */
export function scanVerdict(mk, chars) {
  const layer = mk.invisible > 0 && mk.invisible >= mk.visible
  if (mk.image >= 0.45 && (layer || chars < 300)) return { scan: true, keepText: !layer }
  if (chars < 12 && mk.image > 0) return { scan: true, keepText: true }
  return { scan: false, keepText: true }
}

/* ───────── OCR ───────── */

let current = null // { lang, worker: Promise<Worker> }
let listener = null

function workerFor(lang) {
  if (current?.lang === lang) return current.worker
  const old = current
  const worker = import('tesseract.js').then(({ createWorker }) => createWorker(lang.split('+'), 1, { logger: (m) => listener?.(m) }))
  current = { lang, worker }
  worker.catch(() => current?.worker === worker && (current = null))
  old?.worker.then((w) => w.terminate()).catch(() => {})
  return worker
}

/** Stop the OCR worker (editor closed). */
export function releaseOcr() {
  current?.worker.then((w) => w.terminate()).catch(() => {})
  current = null
}

/** The page drawn at about 300 dpi: the pixels OCR reads and patches are cut from. */
export async function rasterize(source, info) {
  const scale = Math.min(DPI_SCALE, MAX_SIDE / Math.max(info.width, info.height))
  const canvas = document.createElement('canvas')
  await renderSource(source, canvas, scale, info).promise
  return { canvas, scale: canvas.width / info.width, data: null }
}

const pixels = (r) => (r.data ??= r.canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, r.canvas.width, r.canvas.height))

let seq = 0
/**
 * Recognise the text of a rasterised page. Lines come back as editable runs: the viewport box
 * (page units, like pdf.js runs) plus the words with their boxes in raster pixels.
 */
export async function ocrPage(raster, lang, onProgress) {
  const worker = await workerFor(lang)
  listener = (m) => m.status === 'recognizing text' && onProgress?.(m.progress)
  let data
  try {
    ;({ data } = await worker.recognize(raster.canvas, {}, { blocks: true, text: false }))
  } finally {
    listener = null
  }
  const k = 1 / raster.scale
  const out = []
  for (const b of data.blocks ?? [])
    for (const p of b.paragraphs ?? [])
      for (const l of p.lines ?? []) {
        const all = (l.words ?? [])
          .filter((w) => w.text?.trim()) // unsure words too: their pixels must go when the line changes
          .map((w) => ({ text: w.text.trim(), x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, conf: w.confidence }))
          .sort((a, b) => a.x0 - b.x0)
        if (!all.length) continue
        // tesseract sometimes joins things that only share a height — a seal's letters, a margin
        // note — with the line: split where the gap is far wider than a word space
        const h = median(all.map((w) => w.y1 - w.y0)) || 10
        const groups = [[all[0]]]
        for (const w of all.slice(1)) {
          const last = groups.at(-1).at(-1)
          if (w.x0 - last.x1 > h * 1.6) groups.push([w])
          else groups.at(-1).push(w)
        }
        for (const words of groups) {
          const conf = words.reduce((sum, w) => sum + w.conf, 0) / words.length
          const letters = words.map((w) => w.text).join('').replace(/[^\p{L}\p{N}]/gu, '').length
          if (conf < 40 || letters < 2) continue
          const x0 = Math.min(...words.map((w) => w.x0))
          const y0 = Math.min(...words.map((w) => w.y0))
          const x1 = Math.max(...words.map((w) => w.x1))
          const y1 = Math.max(...words.map((w) => w.y1))
          if (y1 - y0 < 5) continue
          out.push({
            id: `ocr${++seq}`,
            scan: true,
            str: words.map((w) => w.text).join(' '),
            words,
            baseline: l.baseline,
            box: { x0, y0, x1, y1 },
            vx: x0 * k,
            vy: y0 * k,
            vw: (x1 - x0) * k,
            vh: (y1 - y0) * k,
          })
        }
      }
  return out
}

/* ───────── Look of a line ───────── */

const FAMILIES = {
  serif: '"Times New Roman", Times, "Liberation Serif", "Noto Serif", serif',
  sans: 'Arial, Helvetica, "Liberation Sans", "Noto Sans", sans-serif',
  mono: '"Courier New", Courier, "Liberation Mono", monospace',
}
export const familyCss = (id) => FAMILIES[id] ?? FAMILIES.sans
const fontOf = (f, px) => `${f.italic ? 'italic ' : ''}${f.bold ? 700 : 400} ${px.toFixed(2)}px ${familyCss(f.font)}`

let ctx2d = null
const measureCtx = () => (ctx2d ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true }))

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w))
  c.height = Math.max(1, Math.ceil(h))
  return c
}

const lumAt = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
const median = (a) => {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y)
  return s[s.length >> 1]
}
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
const fromHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

/** Otsu threshold of a luminance histogram. */
function otsu(hist, total) {
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0
  let wB = 0
  let best = 0
  let t = 128
  for (let i = 0; i < 256; i++) {
    wB += hist[i]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sumB += i * hist[i]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) {
      best = between
      t = i
    }
  }
  return t
}

/** Paper and ink colours, threshold, blur and whether the scan is pure black-and-white. */
function inkAndPaper(img, line) {
  const { data, width } = img
  const b = line.box
  const pad = Math.round((b.y1 - b.y0) * 0.35)
  const x0 = Math.max(0, b.x0 - pad)
  const y0 = Math.max(0, b.y0 - pad)
  const x1 = Math.min(img.width, b.x1 + pad)
  const y1 = Math.min(img.height, b.y1 + pad)
  const hist = new Array(256).fill(0)
  let n = 0
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      hist[Math.round(lumAt(data, (y * width + x) * 4))]++
      n++
    }
  const T = otsu(hist, n)
  const paper = [[], [], []]
  const ink = []
  for (let y = y0; y < y1; y += 1)
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4
      const l = lumAt(data, i)
      if (l > T) {
        if ((x + y) % 3 === 0) for (let c = 0; c < 3; c++) paper[c].push(data[i + c])
      } else ink.push([l, data[i], data[i + 1], data[i + 2]])
    }
  const paperRgb = paper.map(median)
  ink.sort((a, b) => a[0] - b[0])
  const core = ink.slice(0, Math.max(1, Math.ceil(ink.length * 0.2)))
  const inkRgb = [1, 2, 3].map((c) => core.reduce((s, p) => s + p[c], 0) / core.length)
  const paperL = 0.299 * paperRgb[0] + 0.587 * paperRgb[1] + 0.114 * paperRgb[2]
  const inkL = 0.299 * inkRgb[0] + 0.587 * inkRgb[1] + 0.114 * inkRgb[2]
  const span = Math.max(20, paperL - inkL)

  // edge width: pixels between 20 % and 80 % of the way from ink to paper, per ink↔paper crossing
  const lo = inkL + span * 0.2
  const hi = paperL - span * 0.2
  let edges = 0
  let edgePx = 0
  let mid = 0
  for (const w of line.words)
    for (let y = w.y0; y < w.y1; y++) {
      let run = 0
      let from = 0 // −1 ink, 1 paper
      for (let x = Math.max(0, w.x0 - 2); x < Math.min(img.width, w.x1 + 2); x++) {
        const l = lumAt(data, (y * width + x) * 4)
        const kind = l <= lo ? -1 : l >= hi ? 1 : 0
        if (kind === 0) {
          run++
          mid++
          continue
        }
        if (from && from !== kind && run <= 8) {
          edges++
          edgePx += run
        }
        from = kind
        run = 0
      }
    }
  const inkCount = Math.max(1, ink.length)
  const bilevel = mid / inkCount < 0.06
  const edge = edges ? edgePx / edges : 0
  // a Gaussian edge spends ~1.68 σ between 20 % and 80 %; canvas anti-aliasing alone is ~0.45 px
  const sigma = bilevel ? 0 : Math.sqrt(Math.max(0, (edge / 1.68) ** 2 - 0.45 ** 2))
  return { T, paper: paperRgb, ink: inkRgb, paperL, inkL, bilevel, sigma }
}

/** Ink box of a string drawn with `font` (left/right are distances from the pen position). */
function inkBox(str, font) {
  const c = measureCtx()
  c.font = font
  const m = c.measureText(str)
  return { left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent, adv: m.width }
}

/** How a candidate typeface fits one word: size, width ratio and pixel overlap with the scan. */
function fitWord(img, st, w, f) {
  const ref = inkBox(w.text, fontOf(f, 100))
  const ih = ref.asc + ref.desc
  const iw = ref.left + ref.right
  if (ih < 1 || iw < 1) return null
  const W = w.x1 - w.x0
  const H = w.y1 - w.y0
  const px = (100 * H) / ih
  const ratio = W / ((iw * px) / 100)
  const c = canvas(W, H)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.font = fontOf(f, px)
  g.setTransform(ratio, 0, 0, 1, (ref.left * px * ratio) / 100, (ref.asc * px) / 100)
  g.fillText(w.text, 0, 0)
  const r = g.getImageData(0, 0, c.width, c.height).data
  let both = 0
  let either = 0
  let mine = 0
  let theirs = 0
  let edge = 0
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      const a = r[(y * c.width + x) * 4 + 3] > 127
      const sx = w.x0 + x
      const sy = w.y0 + y
      const b = sx < img.width && sy < img.height && lumAt(img.data, (sy * img.width + sx) * 4) < st.T
      if (a && b) both++
      if (a || b) either++
      if (a) {
        mine++
        const at = (xx, yy) => xx >= 0 && yy >= 0 && xx < c.width && yy < c.height && r[(yy * c.width + xx) * 4 + 3] > 127
        if (!at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1)) edge++
      }
      if (b) theirs++
    }
  return { px, ratio, iou: either ? both / either : 0, mine, theirs, edge, desc: (ref.desc * px) / 100, cx: (w.x0 + w.x1) / 2, y1: w.y1 }
}

const CANDIDATES = ['serif', 'sans', 'mono'].flatMap((font) => [false, true].flatMap((bold) => [false, true].map((italic) => ({ font, bold, italic }))))

/**
 * Everything needed to write on this line as the scan does: typeface, size (raster px),
 * width ratio, baseline, slant, ink spread, ink/paper colours and blur.
 */
export function analyzeLine(raster, line) {
  const img = pixels(raster)
  const st = inkAndPaper(img, line)
  const sample = [...line.words]
    .filter((w) => w.text.replace(/[^\p{L}\p{N}]/gu, '').length >= 2)
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, 4)
  const probe = sample.length ? sample : line.words.slice(0, 2)
  let best = null
  for (const f of CANDIDATES) {
    const fits = probe.map((w) => fitWord(img, st, w, f)).filter(Boolean)
    if (!fits.length) continue
    const iou = fits.reduce((s, x) => s + x.iou, 0) / fits.length
    const stretch = median(fits.map((x) => Math.abs(Math.log(x.ratio))))
    const score = iou - 0.6 * stretch
    if (!best || score > best.score) best = { f, fits, score }
  }
  const f = best?.f ?? { font: 'serif', bold: false, italic: false }
  const fits = best?.fits ?? []
  const all = line.words.map((w) => fitWord(img, st, w, f)).filter(Boolean)
  const px = median(all.map((x) => x.px)) || line.box.y1 - line.box.y0
  const sx = Math.min(1.2, Math.max(0.85, median(fits.map((x) => x.ratio)) || 1))

  // baseline: from each word's bottom minus its descent, slope from tesseract's baseline
  const bl = line.baseline
  const slope = bl && Math.abs(bl.x1 - bl.x0) > 10 ? Math.max(-0.1, Math.min(0.1, (bl.y1 - bl.y0) / (bl.x1 - bl.x0))) : 0
  const cx = (line.box.x0 + line.box.x1) / 2
  const by = median(all.map((x) => x.y1 - x.desc - (x.cx - cx) * slope)) || line.box.y1

  // ink spread (toner, pen pressure): extra stroke width so the new words weigh the same
  const mine = fits.reduce((s, x) => s + x.mine, 0)
  const theirs = fits.reduce((s, x) => s + x.theirs, 0)
  const edge = fits.reduce((s, x) => s + x.edge, 0)
  const spread = edge && theirs > mine * 1.06 ? Math.min(px * 0.07, (2 * (theirs - mine)) / edge) : 0

  // gap between words, for inserted / deleted ones
  const gaps = line.words.slice(1).map((w, i) => w.x0 - line.words[i].x1).filter((g) => g > 0)
  const space = median(gaps) || inkBox(' ', fontOf(f, px)).adv * sx

  return {
    ...f,
    px,
    sx,
    slope,
    base: { cx, y: by },
    spread,
    space,
    T: st.T,
    sigma: st.sigma,
    bilevel: st.bilevel,
    ink: hex(st.ink),
    paper: hex(st.paper),
    paperL: st.paperL,
    inkL: st.inkL,
  }
}

/* ───────── Patch ───────── */

/**
 * Old words against the new text, word by word (longest common subsequence): kept words
 * keep their own pixels; each run of changes is a segment { from, to, tokens } of old indices.
 */
export function diffWords(words, text) {
  const nw = text.trim().split(/\s+/).filter(Boolean)
  const ow = words.map((w) => w.text)
  const n = ow.length
  const m = nw.length
  const L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = ow[i] === nw[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const segs = []
  let i = 0
  let j = 0
  let seg = null
  const flush = () => seg && (segs.push(seg), (seg = null))
  while (i < n || j < m) {
    if (i < n && j < m && ow[i] === nw[j]) {
      flush()
      i++
      j++
    } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) {
      seg ??= { from: i, to: i, tokens: [] }
      seg.tokens.push(nw[j++])
    } else {
      seg ??= { from: i, to: i, tokens: [] }
      seg.to = ++i
    }
  }
  flush()
  return segs
}

/** Separable Gaussian blur of a Float32 alpha plane in place. */
function blur(a, w, h, sigma) {
  if (sigma < 0.2) return
  const r = Math.ceil(sigma * 3)
  const k = []
  let sum = 0
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma))
    k.push(v)
    sum += v
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum
  const tmp = new Float32Array(a.length)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0
      for (let i = -r; i <= r; i++) v += a[y * w + Math.min(w - 1, Math.max(0, x + i))] * k[i + r]
      tmp[y * w + x] = v
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0
      for (let i = -r; i <= r; i++) v += tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x] * k[i + r]
      a[y * w + x] = v
    }
}

/**
 * Fill the masked pixels from the paper around them: a smooth base from the nearest clear
 * pixels in the row and the column, plus the grain of clear paper pixels of this same area.
 */
/**
 * Push-pull fill: holes (weight 0) take the weighted average of the clear pixels around them
 * at ever coarser scales, blended back up — smooth, with no streaks along rows or columns.
 */
function pushPull(vals, wts, w, h) {
  if (w <= 1 && h <= 1) return
  const W2 = Math.ceil(w / 2)
  const H2 = Math.ceil(h / 2)
  const cv = new Float32Array(W2 * H2 * 3)
  const cw = new Float32Array(W2 * H2)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const k = wts[i]
      if (!k) continue
      const j = (y >> 1) * W2 + (x >> 1)
      cw[j] += k
      for (let c = 0; c < 3; c++) cv[j * 3 + c] += vals[i * 3 + c] * k
    }
  for (let j = 0; j < W2 * H2; j++) {
    if (cw[j] > 0) for (let c = 0; c < 3; c++) cv[j * 3 + c] /= cw[j]
    cw[j] = Math.min(1, cw[j])
  }
  pushPull(cv, cw, W2, H2)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const k = Math.min(1, wts[i])
      if (k >= 1) continue
      // bilinear sample of the coarse level
      const fx = Math.min(W2 - 1, Math.max(0, (x - 0.5) / 2))
      const fy = Math.min(H2 - 1, Math.max(0, (y - 0.5) / 2))
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const x1 = Math.min(W2 - 1, x0 + 1)
      const y1 = Math.min(H2 - 1, y0 + 1)
      const tx = fx - x0
      const ty = fy - y0
      for (let c = 0; c < 3; c++) {
        const v = (cv[(y0 * W2 + x0) * 3 + c] * (1 - tx) + cv[(y0 * W2 + x1) * 3 + c] * tx) * (1 - ty) + (cv[(y1 * W2 + x0) * 3 + c] * (1 - tx) + cv[(y1 * W2 + x1) * 3 + c] * tx) * ty
        vals[i * 3 + c] = vals[i * 3 + c] * k + v * (1 - k)
      }
      wts[i] = 1
    }
}

/**
 * Fill the masked pixels from the paper around them: a smooth base from the clear paper
 * (push-pull), plus the grain of clear paper pixels of this same area.
 */
function fillPaper(px, mask, w, h, paperT) {
  // ordinary paper: not ink, not the light halos JPEG leaves around letters, and not the faint
  // rim blur leaves right next to ink
  const lums = []
  for (let i = 0; i < w * h; i += 3) if (!mask[i] && lumAt(px, i * 4) > paperT) lums.push(lumAt(px, i * 4))
  const mid = median(lums)
  const mad = median(lums.map((v) => Math.abs(v - mid))) * 1.4826 || 2
  const inky = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) if (lumAt(px, i * 4) < mid - 3 * mad) inky[i] = 1
  const near = new Uint8Array(w * h)
  const R0 = 5
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inky[y * w + x]) continue
      for (let yy = Math.max(0, y - R0); yy <= Math.min(h - 1, y + R0); yy++) for (let xx = Math.max(0, x - R0); xx <= Math.min(w - 1, x + R0); xx++) near[yy * w + xx] = 1
    }
  const clear = (i) => !mask[i] && !near[i] && Math.abs(lumAt(px, i * 4) - mid) < 3 * mad

  const vals = new Float32Array(w * h * 3)
  const wts = new Float32Array(w * h)
  const pool = []
  const mean = [0, 0, 0]
  for (let i = 0; i < w * h; i++) {
    if (!clear(i)) continue
    wts[i] = 1
    for (let c = 0; c < 3; c++) vals[i * 3 + c] = px[i * 4 + c]
    if (i % 2 === 0) pool.push(i)
  }
  for (const i of pool) for (let c = 0; c < 3; c++) mean[c] += px[i * 4 + c] / pool.length
  // the base is the paper's slow shading only: blur the clear pixels' grain away first
  const base = new Float32Array(vals)
  const bw = new Float32Array(wts)
  if (!pool.length) {
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) base[i * 3 + c] = mid
  } else {
    // a coarse version of the clear paper, then push-pull into the holes
    for (let i = 0; i < w * h; i++) if (bw[i]) for (let c = 0; c < 3; c++) base[i * 3 + c] = mean[c] * 0.5 + base[i * 3 + c] * 0.5
    pushPull(base, bw, w, h)
  }
  let seed = 12345
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  const out = new Float32Array(w * h * 3)
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue
    const g = pool.length ? pool[Math.floor(rnd() * pool.length)] : -1
    for (let c = 0; c < 3; c++) out[i * 3 + c] = base[i * 3 + c] + (g >= 0 ? px[g * 4 + c] - mean[c] : 0)
  }
  return out
}

/**
 * Picture that replaces part of a scanned line with `text`. `look` is analyzeLine's result,
 * overridden by what the user picked (size in page units, colour, typeface, bold, italic).
 * Returns { src, x, y, w, h } in page units, or null when nothing has to change.
 */
export function makePatch(raster, line, text, look) {
  const img = pixels(raster)
  const S = raster.scale
  const words = line.words
  const segs = diffWords(words, text)
  if (!segs.length) return null
  const f = { font: look.font, bold: look.bold, italic: look.italic }
  const font = fontOf(f, look.size * S)
  const sx = look.sx
  const gap = look.space
  const baseAt = (x) => look.base.y + (x - look.base.cx) * look.slope

  // lay the line out again from the first change: where each segment's new words go and how
  // far the kept words after it move
  const draws = [] // { str, x (ink start), ib }
  const lifted = [] // old words taken off the paper
  const spans = [] // and everything between the first and last of each run of them
  const moved = [] // { w, dx } kept words drawn again further along
  let shift = 0
  let k = segs[0].from
  let reach = segs[0].from < words.length ? words[segs[0].from].x0 : words.at(-1).x1
  for (const sg of segs) {
    for (; k < sg.from; k++) if (Math.abs(shift) >= 0.5) moved.push({ w: words[k], dx: shift })
    const str = sg.tokens.join(' ')
    const ib = str ? inkBox(str, font) : null
    const old = words.slice(sg.from, sg.to)
    lifted.push(...old)
    if (old.length > 1) spans.push({ x0: old[0].x0, x1: old.at(-1).x1 })
    // a replaced run is set from the same pen position as the old words (as a typesetter
    // would), so the gap before it stays the line's own; insertions start one gap after
    let start
    if (old.length && ib) {
      const ob = inkBox(old.map((w) => w.text).join(' '), font)
      const pen = old[0].x0 + shift + ob.left * sx
      start = pen - ib.left * sx
    } else if (old.length) start = old[0].x0 + shift
    else if (sg.from > 0) start = words[sg.from - 1].x1 + shift + gap
    else start = words[0].x0
    const end = ib ? start + (ib.left + ib.right) * sx : start
    if (ib) draws.push({ str, x: start, ib })
    reach = Math.max(reach, end, old.at(-1)?.x1 ?? 0)
    if (sg.to < words.length) {
      const next = words[sg.to]
      // the next kept word keeps its gap after new words, or takes the place of deleted ones
      shift = ib ? (old.length ? end - old.at(-1).x1 : end + gap - next.x0) : start - next.x0
    }
    k = sg.to
  }
  for (; k < words.length; k++) if (Math.abs(shift) >= 0.5) moved.push({ w: words[k], dx: shift })
  for (const m of moved) reach = Math.max(reach, m.w.x1, m.w.x1 + m.dx)
  const first = Math.min(...[...lifted.map((w) => w.x0), ...draws.map((d) => d.x)])

  // area of the patch, in raster pixels
  const sigma = look.sigma
  const pad = Math.ceil(10 + 3 * sigma + look.spread) // wider than the erased margin: clear paper on every side
  let top = line.box.y0
  let bottom = line.box.y1
  for (const d of draws) {
    const xe = d.x + (d.ib.left + d.ib.right) * sx
    top = Math.min(top, baseAt(d.x) - d.ib.asc, baseAt(xe) - d.ib.asc)
    bottom = Math.max(bottom, baseAt(d.x) + d.ib.desc, baseAt(xe) + d.ib.desc)
  }
  const X0 = Math.max(0, Math.floor(first - pad))
  const X1 = Math.min(img.width, Math.ceil(reach + pad))
  const Y0 = Math.max(0, Math.floor(top - pad))
  const Y1 = Math.min(img.height, Math.ceil(bottom + pad))
  const W = X1 - X0
  const H = Y1 - Y0
  if (W < 2 || H < 2) return null

  const src = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) src.set(img.data.subarray(((Y0 + y) * img.width + X0) * 4, ((Y0 + y) * img.width + X1) * 4), y * W * 4)

  // 1. lift the old words (and the ones that move) off the paper: their whole box, with a
  // margin for blur, ink spread and the JPEG ringing around letters
  const mask = new Uint8Array(W * H)
  const grow = Math.ceil(4 + 2 * sigma + look.spread)
  const boxes = [...lifted, ...moved.map((m) => m.w), ...spans.map((sp) => ({ x0: sp.x0, x1: sp.x1, y0: line.box.y0, y1: line.box.y1 }))]
  for (const w of boxes)
    for (let y = Math.max(0, w.y0 - grow - Y0); y < Math.min(H, w.y1 + grow - Y0); y++)
      for (let x = Math.max(0, w.x0 - grow - X0); x < Math.min(W, w.x1 + grow - X0); x++) mask[y * W + x] = 1
  const filled = fillPaper(src, mask, W, H, look.T)
  const out = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = mask[i] ? filled[i * 3 + c] : src[i * 4 + c]

  // 2. kept words that move: their own pixels, laid on as ink (darken)
  for (const { w, dx: fdx } of moved) {
    const dx = Math.round(fdx)
    for (let y = Math.max(0, w.y0 - grow - Y0); y < Math.min(H, w.y1 + grow - Y0); y++)
      for (let x = Math.max(0, w.x0 - grow - X0); x < Math.min(W, w.x1 + grow - X0); x++) {
        const tx = x + dx
        if (tx < 0 || tx >= W) continue
        const i = (y * W + x) * 4
        const j = (y * W + tx) * 3
        for (let c = 0; c < 3; c++) out[j + c] = Math.min(out[j + c], src[i + c])
      }
  }

  // 3. the new words in the line's look: drawn, spread, blurred like the scan, laid on as ink
  if (draws.length) {
    const c = canvas(W, H)
    const g = c.getContext('2d', { willReadFrequently: true })
    for (const d of draws) {
      g.font = font
      g.setTransform(1, 0, 0, 1, d.x - X0 + d.ib.left * sx, baseAt(d.x) - Y0)
      g.rotate(Math.atan(look.slope))
      g.scale(sx, 1)
      g.fillStyle = '#000'
      g.fillText(d.str, 0, 0)
      if (look.spread > 0.25) {
        g.lineJoin = 'round'
        g.lineWidth = look.spread / sx
        g.strokeStyle = '#000'
        g.strokeText(d.str, 0, 0)
      }
    }
    const r = g.getImageData(0, 0, W, H).data
    const a = new Float32Array(W * H)
    for (let i = 0; i < W * H; i++) a[i] = r[i * 4 + 3] / 255
    blur(a, W, H, sigma)
    const ink = fromHex(look.color)
    for (let i = 0; i < W * H; i++) {
      let q = a[i]
      if (look.bilevel) q = q >= 0.5 ? 1 : 0
      if (q <= 0) continue
      for (let ch = 0; ch < 3; ch++) out[i * 3 + ch] = Math.min(out[i * 3 + ch], out[i * 3 + ch] * (1 - q) + ink[ch] * q)
    }
  }

  const pc = canvas(W, H)
  const pg = pc.getContext('2d')
  const id = pg.createImageData(W, H)
  for (let i = 0; i < W * H; i++) {
    id.data[i * 4] = out[i * 3]
    id.data[i * 4 + 1] = out[i * 3 + 1]
    id.data[i * 4 + 2] = out[i * 3 + 2]
    id.data[i * 4 + 3] = 255
  }
  pg.putImageData(id, 0, 0)
  return { src: pc.toDataURL('image/png'), x: X0 / S, y: Y0 / S, w: W / S, h: H / S }
}

/* ───────── Moving parts of a scan ───────── */

/**
 * Lift a part of the scan (box in page units) so it can be moved: the piece is the ink on a
 * transparent ground (paper taken out, colours kept), and `fill` is the paper put back where it
 * was (a little larger picture, its edge untouched, so it joins the scan without a seam).
 */
export function liftRegion(raster, box) {
  const img = pixels(raster)
  const S = raster.scale
  const x0 = Math.max(0, Math.floor(box.x * S))
  const y0 = Math.max(0, Math.floor(box.y * S))
  const x1 = Math.min(img.width, Math.ceil((box.x + box.w) * S))
  const y1 = Math.min(img.height, Math.ceil((box.y + box.h) * S))
  if (x1 - x0 < 3 || y1 - y0 < 3) return null
  const M = 14 // clear paper around the hole, for the fill
  const X0 = Math.max(0, x0 - M)
  const Y0 = Math.max(0, y0 - M)
  const X1 = Math.min(img.width, x1 + M)
  const Y1 = Math.min(img.height, y1 + M)
  const W = X1 - X0
  const H = Y1 - Y0
  const src = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) src.set(img.data.subarray(((Y0 + y) * img.width + X0) * 4, ((Y0 + y) * img.width + X1) * 4), y * W * 4)

  // paper and ink of this area
  const hist = new Array(256).fill(0)
  for (let i = 0; i < W * H; i++) hist[Math.round(lumAt(src, i * 4))]++
  const T = otsu(hist, W * H)
  const paperPx = [[], [], []]
  const inkL = []
  for (let i = 0; i < W * H; i += 2) {
    const l = lumAt(src, i * 4)
    if (l > T) for (let c = 0; c < 3; c++) paperPx[c].push(src[i * 4 + c])
    else inkL.push(l)
  }
  const paper = paperPx.map(median)
  const paperL = 0.299 * paper[0] + 0.587 * paper[1] + 0.114 * paper[2]
  inkL.sort((a, b) => a - b)
  const darkL = inkL.length ? inkL[Math.floor(inkL.length * 0.2)] : 0
  const lums = paperPx[0].map((_, k) => 0.299 * paperPx[0][k] + 0.587 * paperPx[1][k] + 0.114 * paperPx[2][k])
  const noise = median(lums.map((v) => Math.abs(v - paperL))) * 1.4826 * 2.5 || 4
  const span = Math.max(20, paperL - darkL - noise)

  // the piece: alpha from how far a pixel is below the paper, colour with the paper taken out
  const pw = x1 - x0
  const ph = y1 - y0
  const piece = canvas(pw, ph)
  const pg = piece.getContext('2d')
  const pd = pg.createImageData(pw, ph)
  for (let y = 0; y < ph; y++)
    for (let x = 0; x < pw; x++) {
      const i = ((y + y0 - Y0) * W + (x + x0 - X0)) * 4
      const l = lumAt(src, i)
      const a = Math.max(0, Math.min(1, (paperL - noise - l) / span))
      const o = (y * pw + x) * 4
      if (a <= 0) continue
      for (let c = 0; c < 3; c++) pd.data[o + c] = (src[i + c] - paper[c] * (1 - a)) / a
      pd.data[o + 3] = Math.round(a * 255)
    }
  pg.putImageData(pd, 0, 0)

  // the hole, filled with paper
  const mask = new Uint8Array(W * H)
  for (let y = y0 - Y0; y < y1 - Y0; y++) for (let x = x0 - X0; x < x1 - X0; x++) mask[y * W + x] = 1
  const filled = fillPaper(src, mask, W, H, T)
  const fc = canvas(W, H)
  const fg = fc.getContext('2d')
  const fd = fg.createImageData(W, H)
  for (let i = 0; i < W * H; i++) {
    for (let c = 0; c < 3; c++) fd.data[i * 4 + c] = mask[i] ? filled[i * 3 + c] : src[i * 4 + c]
    fd.data[i * 4 + 3] = 255
  }
  fg.putImageData(fd, 0, 0)
  return {
    piece: { src: piece.toDataURL('image/png'), x: x0 / S, y: y0 / S, w: pw / S, h: ph / S },
    fill: { src: fc.toDataURL('image/png'), x: X0 / S, y: Y0 / S, w: W / S, h: H / S },
  }
}

/* ───────── Page orientation and straightening ───────── */

/** Median colour of the raster's outer border: the paper the scanner saw around the page. */
function borderPaper(c) {
  const g = c.getContext('2d', { willReadFrequently: true })
  const W = c.width
  const H = c.height
  const px = [[], [], []]
  const take = (x, y, w, h) => {
    const d = g.getImageData(x, y, w, h).data
    for (let i = 0; i < d.length; i += 4 * 7) for (let k = 0; k < 3; k++) px[k].push(d[i + k])
  }
  const b = Math.max(2, Math.round(Math.min(W, H) * 0.01))
  take(0, 0, W, b)
  take(0, H - b, W, b)
  take(0, 0, b, H)
  take(W - b, 0, b, H)
  return px.map(median)
}

/**
 * The scan turned by a quarter-turn multiple and straightened by `skew` degrees, on a page of
 * the same size (a sideways turn is fitted inside it); uncovered corners get the paper colour.
 */
export function turnRaster(raster, turn, skew = 0) {
  const src = raster.canvas
  const W = src.width
  const H = src.height
  const c = canvas(W, H)
  const g = c.getContext('2d')
  g.fillStyle = hex(borderPaper(src))
  g.fillRect(0, 0, W, H)
  g.translate(W / 2, H / 2)
  g.rotate(((turn + skew) * Math.PI) / 180)
  if (turn % 180) {
    const k = Math.min(W / H, H / W)
    g.scale(k, k)
  }
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, -W / 2, -H / 2)
  return { canvas: c, scale: raster.scale, data: null }
}

/** A smaller copy of a raster (longest side at most `max` px), for quick trial reads. */
export function shrinkRaster(raster, max) {
  const src = raster.canvas
  const k = Math.min(1, max / Math.max(src.width, src.height))
  if (k === 1) return raster
  const c = canvas(src.width * k, src.height * k)
  const g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, c.width, c.height)
  return { canvas: c, scale: raster.scale * k, data: null }
}

/** Skew of the text lines in degrees (what to turn by to make them level), from −6° to 6°. */
export function measureSkew(raster) {
  const src = raster.canvas
  const k = Math.min(1, 1200 / src.width)
  const w = Math.round(src.width * k)
  const h = Math.round(src.height * k)
  const c = canvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(src, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h).data
  const hist = new Array(256).fill(0)
  for (let i = 0; i < w * h; i++) hist[Math.round(lumAt(d, i * 4))]++
  const T = otsu(hist, w * h)
  const pts = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lumAt(d, (y * w + x) * 4) < T) pts.push(x, y)
  if (pts.length < 200) return 0
  const step = Math.max(1, Math.floor(pts.length / 2 / 150000))
  const score = (deg) => {
    const t = Math.tan((deg * Math.PI) / 180)
    const bins = new Float64Array(h * 2 + 10)
    for (let i = 0; i < pts.length; i += 2 * step) {
      const y = Math.round(pts[i + 1] + pts[i] * t + h * 0.5)
      if (y >= 0 && y < bins.length) bins[y]++
    }
    let s = 0
    for (const b of bins) s += b * b
    return s
  }
  let best = 0
  let bestS = -1
  for (let a = -6; a <= 6.001; a += 0.25) {
    const s = score(a)
    if (s > bestS) [best, bestS] = [a, s]
  }
  for (let a = best - 0.25; a <= best + 0.25; a += 0.05) {
    const s = score(a)
    if (s > bestS) [best, bestS] = [a, s]
  }
  // lines at slope −tan(best) in image space: turning by +best degrees makes them level
  return Math.abs(best) < 0.1 ? 0 : +best.toFixed(2)
}

/** How well a page was read: letters in words recognised with good confidence. */
export function ocrScore(lines) {
  let n = 0
  for (const l of lines) for (const w of l.words) if (w.conf >= 70) n += w.text.replace(/[^\p{L}\p{N}]/gu, '').length
  return n
}

/* ───────── Pictures in the scan's look ───────── */

/** The scan's look for pictures put on it: paper, ink, blur, grain, colour or grey. */
export function pageLook(raster, lines) {
  const img = pixels(raster)
  const sample = lines.filter((l) => l.words.length >= 3).slice(0, 8)
  const looks = sample.map((l) => inkAndPaper(img, l))
  const paper = looks.length ? [0, 1, 2].map((c) => median(looks.map((x) => x.paper[c]))) : borderPaper(raster.canvas)
  const ink = looks.length ? [0, 1, 2].map((c) => median(looks.map((x) => x.ink[c]))) : [30, 30, 30]
  const sigma = looks.length ? median(looks.map((x) => x.sigma)) : 0.8
  const bilevel = looks.length ? looks.filter((x) => x.bilevel).length > looks.length / 2 : false
  // colour or grey: a colour scan has some clearly coloured pixels (blue ink, a stamp, a logo)
  const d = img.data
  let coloured = 0
  let n = 0
  for (let i = 0; i < d.length; i += 4 * 97) {
    if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 45) coloured++
    n++
  }
  // paper grain: spread of light pixels around the paper tone
  const pl = 0.299 * paper[0] + 0.587 * paper[1] + 0.114 * paper[2]
  const dev = []
  for (let i = 0; i < d.length; i += 4 * 499) {
    const l = lumAt(d, i)
    if (Math.abs(l - pl) < 30) dev.push(Math.abs(l - pl))
  }
  const grain = (median(dev) || 1) * 1.4826
  return { paper, ink, sigma, bilevel, grey: coloured / Math.max(1, n) < 0.002, grain, scale: raster.scale }
}

/**
 * A picture (image element or canvas) made to look printed and scanned with the page: its
 * tones laid between the page's ink and paper, grey when the scan is, blurred and grained like
 * it, at the scan's resolution for a box of w × h page units. Transparent parts stay clear.
 */
export function scanify(image, w, h, look) {
  const W = Math.max(1, Math.round(w * look.scale))
  const H = Math.max(1, Math.round(h * look.scale))
  const c = canvas(W, H)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(image, 0, 0, W, H)
  const id = g.getImageData(0, 0, W, H)
  const d = id.data
  const planes = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)]
  for (let i = 0; i < W * H; i++) {
    const l = lumAt(d, i * 4)
    for (let k = 0; k < 3; k++) {
      const v = (look.grey ? l : d[i * 4 + k]) / 255
      planes[k][i] = look.ink[k] + (look.paper[k] - look.ink[k]) * v
    }
  }
  // the scan's blur (a touch more: a picture printed then scanned is softer than its text)
  for (const p of planes) blur(p, W, H, Math.max(0.6, look.sigma * 1.15))
  let seed = 9876
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  for (let i = 0; i < W * H; i++) {
    const n = (rnd() + rnd() + rnd() - 1.5) * 2 * look.grain
    for (let k = 0; k < 3; k++) {
      let v = planes[k][i] + n
      if (look.bilevel) v = v < (look.ink[k] + look.paper[k]) / 2 ? look.ink[k] : look.paper[k]
      d[i * 4 + k] = v
    }
  }
  g.putImageData(id, 0, 0)
  const opaque = (() => {
    for (let i = 3; i < d.length; i += 4 * 13) if (d[i] < 250) return false
    return true
  })()
  return opaque ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png')
}
