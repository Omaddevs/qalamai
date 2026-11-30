// «AI dizayn»: a presentation design the AI composes for the topic instead of a ready template.
// It is built from the design system's own parts, so every page still draws well:
//   palette (bg, text, accent, accent2) · a type pairing · a background composition · skin tokens.
// The whole design fits in the deck's templateId ("ai-…", ≤ 60 chars), so it syncs, shares and
// exports like any template. Read by the server (prompt + checks) and the editor (theme).

/** Type pairings, borrowed (fonts, weight, scale) from the studio design with this id. */
export const AI_TYPES = [
  ['consult', 'Source Serif 4 + Source Sans 3 — trustworthy corporate serif'],
  ['annual', 'Playfair Display + Source Sans 3 — elegant editorial, high contrast serif'],
  ['proposal', 'Cormorant Garamond + Mulish — refined, luxury, ceremonial'],
  ['academic', 'EB Garamond + Noto Sans — classic academic book serif'],
  ['research', 'Literata + Noto Sans — modern scholarly serif'],
  ['defense', 'PT Serif + PT Sans — formal, official, state and law'],
  ['doctoral', 'Old Standard TT + Spectral — historic, archival, old print'],
  ['estate', 'Forum + Mulish — classical, architecture, heritage'],
  ['travel', 'Merriweather + Nunito Sans — warm storytelling'],
  ['product', 'Inter — clean modern product and science'],
  ['growth', 'Manrope — friendly modern rounded'],
  ['investor', 'Onest — sleek startup and fintech'],
  ['ai', 'Golos Text — neutral technology'],
  ['finance', 'IBM Plex Sans — engineering, data, precise'],
  ['medical', 'Nunito Sans — soft, calm, health and care'],
  ['shop', 'Montserrat + Open Sans — energetic marketing'],
  ['boldcase', 'Rubik + Inter — bold, strong statements (uppercase titles)'],
  ['typeset', 'Unbounded + Jost — wide expressive display, creative'],
  ['robotics', 'Russo One + Roboto — industrial, sport, machines'],
  ['cinema', 'Oswald + Inter — condensed cinematic, film, history drama'],
  ['artdir', 'Tenor Sans + Jost — minimal fashion and art'],
  ['brandup', 'Dela Gothic One + Rubik — loud poster, youth'],
  ['archi', 'Didact Gothic — quiet geometric, architecture'],
  ['social', 'Comfortaa + Nunito — playful, kids, social media'],
]

/** Background compositions (motifs), borrowed from the studio design with this id. */
export const AI_BACKDROPS = [
  ['consult', 'thin top band, header and footer rules — sober corporate'],
  ['finance', 'side band, header, chart axis on the cover — finance and data'],
  ['annual', 'header line and a huge faint number — annual report'],
  ['proposal', 'cover band, fine corner marks, footer — premium proposal'],
  ['academic', 'thin page frame and soft rings — university, thesis'],
  ['research', 'fine grid, header and footer — research, lab, science'],
  ['doctoral', 'double frame and corner ornaments — classic, historic, humanities'],
  ['medical', 'soft wave and plus signs — medicine, pharmacy, health'],
  ['scholar', 'almost bare page, only a footer — minimal, text first'],
  ['growth', 'rising bars and dots — growth, economy, agriculture'],
  ['investor', 'glowing blobs on a faint grid — dark startup, innovation'],
  ['product', 'soft glow and dots — product, app, modern'],
  ['conference', 'orbits and dots — conference, space, physics'],
  ['ai', 'glow and a neural network mesh — AI, computing'],
  ['quantum', 'dots and orbits — deep science, astronomy, quantum'],
  ['web3', 'hexagons and glow — crypto, chemistry, molecules'],
  ['robotics', 'circuit lines and hazard stripes — engineering, industry'],
  ['swiss', 'column grid and a big number — Swiss design, architecture'],
  ['brutal', 'side band and crosshairs — brutalist, bold, editorial'],
  ['artdir', 'abstract shapes and a strip — art, design, culture'],
  ['cinema', 'letterbox bars — film, drama, storytelling'],
  ['fashion', 'thin strips, header and footer — fashion, lifestyle'],
  ['marketing', 'disc and squiggle — marketing, advertising, fun'],
  ['estate', 'arches — architecture, real estate, heritage, Islamic art'],
  ['travel', 'route line, disc, wave — travel, geography, tourism'],
  ['civic', 'stripe and rings — government, law, society'],
  ['health', 'wave and plus — sport, healthy life, biology'],
  ['archi', 'columns and dimension lines — architecture, construction'],
  ['social', 'halftone and stickers — social media, kids, youth'],
  ['brandup', 'bold shapes — branding, posters, youth'],
]

/** Skin tokens the AI may pick (the design system's own values). */
export const AI_TOKENS = {
  cover: ['left', 'center', 'split'],
  frame: ['round', 'flat', 'glow', 'oval', 'tall', 'polaroid', 'pill', 'arch'],
  cards: ['flat', 'outline', 'shadow', 'line', 'glass', 'left', 'tint', 'notch'],
  rules: ['none', 'long', 'bar', 'gradient', 'square', 'double', 'dot', 'dash'],
  heads: ['tight', 'wide', 'gradient', 'light', 'italic'],
  kicker: ['plain', 'pill', 'mono', 'line'],
  photo: ['warm', 'vivid', 'mono', 'film'],
}
const TOKEN_KEYS = Object.keys(AI_TOKENS)

/* ───────── colour ───────── */

const HEX = /^#?([0-9a-f]{6})$/i
export const hexOf = (v) => {
  const m = HEX.exec(String(v ?? '').trim())
  return m ? `#${m[1].toLowerCase()}` : null
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const toHex = (c) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`
/** Relative luminance (WCAG). */
export function luminance(h) {
  return rgb(h)
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0)
}
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** a → b by t (0 = a, 1 = b). */
export const mix = (a, b, t) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t))
/** The colour nudged towards black or white until it reaches `ratio` against `bg`. */
export function readable(color, bg, ratio) {
  if (contrast(color, bg) >= ratio) return color
  const to = luminance(bg) > 0.4 ? '#000000' : '#ffffff'
  for (let t = 0.1; t <= 1.0001; t += 0.1) {
    const c = mix(color, to, t)
    if (contrast(c, bg) >= ratio) return c
  }
  return to
}

/* ───────── checking and packing ───────── */

const idx = (list, v) => list.findIndex((x) => (Array.isArray(x) ? x[0] : x) === v)

/**
 * The model's design → a checked spec, or null. Text is made readable on the background (≥ 7:1 for
 * text, ≥ 3:1 for the accents), unknown parts fall back to safe values.
 */
export function cleanDesign(raw) {
  if (!raw || typeof raw !== 'object') return null
  const bg = hexOf(raw.bg)
  if (!bg) return null
  const dark = luminance(bg) < 0.25
  const text = readable(hexOf(raw.text) ?? (dark ? '#f5f5f7' : '#14161c'), bg, 7)
  const accent = readable(hexOf(raw.accent) ?? (dark ? '#7aa2ff' : '#2563eb'), bg, 3)
  const accent2 = readable(hexOf(raw.accent2) ?? text, bg, 3)
  const spec = {
    bg,
    text,
    accent,
    accent2,
    type: idx(AI_TYPES, raw.type) >= 0 ? raw.type : 'product',
    backdrop: idx(AI_BACKDROPS, raw.backdrop) >= 0 ? raw.backdrop : 'product',
    upper: raw.upper === true,
  }
  for (const k of TOKEN_KEYS) spec[k] = AI_TOKENS[k].includes(raw[k]) ? raw[k] : AI_TOKENS[k][0]
  return spec
}

const B36 = '0123456789abcdefghijklmnopqrstuvwxyz'
/** spec → "ai-" + 4 colours + one character per choice (37 characters). */
export function encodeDesign(s) {
  const c = (i) => B36[i] ?? '0'
  return `ai-${[s.bg, s.text, s.accent, s.accent2].map((h) => h.slice(1)).join('')}${c(idx(AI_TYPES, s.type))}${c(idx(AI_BACKDROPS, s.backdrop))}${TOKEN_KEYS.map((k) => c(AI_TOKENS[k].indexOf(s[k]))).join('')}${s.upper ? '1' : '0'}`
}

const ID_RE = /^ai-([0-9a-f]{24})([0-9a-z]{2})([0-9a-z]{7})([01])$/
export const isAiDesignId = (id) => typeof id === 'string' && ID_RE.test(id)

/** "ai-…" → spec, or null for anything else. */
export function decodeDesign(id) {
  const m = ID_RE.exec(String(id ?? ''))
  if (!m) return null
  const [bg, text, accent, accent2] = [0, 6, 12, 18].map((i) => `#${m[1].slice(i, i + 6)}`)
  const at = (list, ch) => list[B36.indexOf(ch)]
  const type = at(AI_TYPES, m[2][0])
  const backdrop = at(AI_BACKDROPS, m[2][1])
  if (!type || !backdrop) return null
  const spec = { bg, text, accent, accent2, type: type[0], backdrop: backdrop[0], upper: m[4] === '1' }
  for (const [i, k] of TOKEN_KEYS.entries()) {
    const v = at(AI_TOKENS[k], m[3][i])
    if (!v) return null
    spec[k] = v
  }
  return spec
}

/** The part of the deck prompt that asks for a design (the design line comes before the outline). */
export const DESIGN_PROMPT = `DESIGN
Line 1 (before the outline) is the design of this deck, made for its topic and audience — a professional designer's choice, not a generic one:
{"design":{"bg":"#rrggbb","text":"#rrggbb","accent":"#rrggbb","accent2":"#rrggbb","type":TYPE,"backdrop":BACKDROP,"cover":"${AI_TOKENS.cover.join('|')}","frame":"${AI_TOKENS.frame.join('|')}","cards":"${AI_TOKENS.cards.join('|')}","rules":"${AI_TOKENS.rules.join('|')}","heads":"${AI_TOKENS.heads.join('|')}","kicker":"${AI_TOKENS.kicker.join('|')}","photo":"${AI_TOKENS.photo.join('|')}","upper":false}}
- Colours: a deliberate palette that evokes the subject (pharmacy: clinical teal on near-white; Uzbek history: lapis blue and gold on parchment; a startup pitch: electric accent on deep navy; ecology: forest green and sand). bg is a solid colour; text must read easily on it; accent is the main highlight, accent2 a supporting colour that harmonises with it. Avoid default blue-on-white unless it truly fits.
- TYPE (font pairing) is one of: ${AI_TYPES.map(([id, d]) => `"${id}" (${d})`).join('; ')}.
- BACKDROP (background composition) is one of: ${AI_BACKDROPS.map(([id, d]) => `"${id}" (${d})`).join('; ')}.
- Make the parts agree: a formal academic deck gets a serif TYPE, a calm backdrop, "line" or "outline" cards; a youth or marketing deck can be bold. Use "upper": true only with a bold sans TYPE.`
