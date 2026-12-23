// Dark mode without touching 40 stylesheets by hand.
//
// The app's CSS is full of literal colours (#fff cards, #0b0b0d text, #ebe8e1 borders). At build time
// (and in `vite dev`) this PostCSS plugin rewrites every neutral literal in the app's interface files to
// `var(--dk-<role>, <the literal>)`. Light mode defines no --dk-* variable, so the fallback — the very same
// colour — is used and nothing changes. `html[data-theme=dark]` (src/theme.css) defines them, and the
// whole interface turns dark at once.
//
// Roles, chosen by property and lightness:
//   background  near-white → s1 · light grey → s2 · grey → s3 · near-black → ink (with its white text → on-ink)
//   color       near-black → t1 · dark grey → t2 · grey → t3
//   border      light grey → l1
// Light tinted backgrounds (pastel cards, lime tints) keep a hint of their hue in dark mode through a
// second declaration with color-mix(); browsers without color-mix keep the first one.
//
// Content that must stay paper-white (slide and page previews) sits in `.theme-paper`, which resets
// every --dk-* variable (src/theme.css). Slide templates and the editor are not rewritten at all.

const INCLUDE = /[\\/]src[\\/](styles\.css|theme\.css|home[\\/]|components[\\/]|files[\\/]|auth[\\/]|qr[\\/]|handwriting[\\/]|tools[\\/]|landing[\\/]live-stats|share[\\/]share)/
const SKIP_FILE = /theme\.css$|pro-badge\.css$/
// the editor stays light, but the home rail and icon buttons borrow these rules from editor.css
const SHARED_FILE = /[\\/]src[\\/]editor[\\/]editor\.css$/
const SHARED_RULE = /\.ed-rail|\.ed-ibtn|\.menu-soon|\.ed-pro-chip|\.pro-modal/

const HEX = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi
const WHITE_WORD = /(^|[\s,(])white(?=$|[\s,)])/gi
// rgba() of a light neutral (white glass, frosted bars)
const RGBA_LIGHT = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*([0-9.]+)\s*\)/g
const RGBA_WHITE_SPACE = /rgba?\(\s*255\s+255\s+255\s*\/\s*([0-9.]+%?)\s*\)/g

function rgbOf(hex) {
  let h = hex.slice(1)
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 }
}

function describe(hex) {
  const { r, g, b, a } = rgbOf(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const light = (max + min) / 2 / 255
  // warm greys (#ebe8e1) and cool greys (#e6e8ec) are both neutral
  const neutral = max - min <= 24
  return { light, neutral, alpha: a }
}

const roleOfProp = (prop) => {
  const p = prop.toLowerCase()
  if (p === 'background' || p === 'background-color' || p === 'background-image') return 'bg'
  if (p === 'color' || p === '-webkit-text-fill-color' || p === 'caret-color' || p === 'fill' || p === 'stroke') return 'text'
  // a light ring drawn with box-shadow (inset 0 0 0 1px #e9e5dd) is a border too
  if (p.startsWith('border') || p.startsWith('outline') || p === 'column-rule' || p === 'text-decoration-color' || p === 'box-shadow') return 'line'
  if (p.startsWith('--')) {
    if (/brand|accent|tint-|qc-guy|shade|glow|aurora/.test(p)) return null
    if (/(^--|-)(bg|surface|paper|card|panel|sheet|fill|field|chip|pill|base|plate|well)\b/.test(p)) return 'bg'
    if (/(^--|-)(line|border|rule|stroke|divider|edge|hair)\b/.test(p)) return 'line'
    if (/(^--|-)(ink|text|muted|fg|title|head|label|sub|dim|soft-ink|copy)(-\d)?\b/.test(p)) return 'text'
  }
  return null
}

function mapHex(hex, role, ctx) {
  const d = describe(hex)
  if (d.alpha < 0.98) return null
  if (role === 'bg') {
    if (d.neutral) {
      if (d.light >= 0.975) return `var(--dk-s1, ${hex})`
      if (d.light >= 0.925) return `var(--dk-s2, ${hex})`
      if (d.light >= 0.82) return `var(--dk-s3, ${hex})`
      // a dark panel painted with a gradient is dark by design (it stays so); a flat black fill is a
      // primary button or chip, which turns white
      if (ctx.gradient || ctx.brandText) return null
      if (d.light <= 0.16) return `var(--dk-ink, ${hex})`
      if (d.light <= 0.3) return `var(--dk-ink-2, ${hex})`
      return null
    }
    if (d.light >= 0.86) return { mix: `color-mix(in srgb, ${hex} var(--dk-tint, 100%), var(--dk-s1, #fff))` }
    return null
  }
  if (role === 'text') {
    if (d.neutral) {
      if (ctx.onBrand || ctx.onColor || ctx.darkPanel) return null
      if (d.light <= 0.2) return `var(--dk-t1, ${hex})`
      if (d.light <= 0.42) return `var(--dk-t2, ${hex})`
      if (d.light <= 0.72) return `var(--dk-t3, ${hex})`
      if (d.light >= 0.97 && ctx.inkBg) return `var(--dk-on-ink, ${hex})`
      return null
    }
    // dark coloured text (amber, red, green, lime-dark) is lifted towards white in dark mode
    if (d.light <= 0.4 && !ctx.onBrand && !ctx.onColor) return { mix: `color-mix(in srgb, ${hex} var(--dk-lift, 100%), #f5f5f6)` }
    return null
  }
  if (role === 'line') {
    if (d.neutral && d.light >= 0.72) return `var(--dk-l1, ${hex})`
    if (!d.neutral && d.light >= 0.8) return { mix: `color-mix(in srgb, ${hex} var(--dk-tint, 100%), var(--dk-l1, #e6e8ec))` }
    if (d.neutral && d.light <= 0.16 && ctx.inkBg && !ctx.darkPanel) return `var(--dk-ink, ${hex})`
    return null
  }
  return null
}

/** The rule's own background, for deciding what its text sits on. */
function ruleContext(rule) {
  const ctx = { onBrand: false, onColor: false, inkBg: false, darkPanel: false, brandText: false }
  rule.each((n) => {
    if (n.type !== 'decl') return
    const p = n.prop.toLowerCase()
    // lime text on a black chip: the chip stays black in dark mode (lime on white can't be read)
    if (p === 'color' && /var\(--brand\)|var\(--brand,|#c6f432/i.test(n.value)) ctx.brandText = true
    if (p !== 'background' && p !== 'background-color' && p !== 'background-image') return
    const v = n.value
    if (/--brand|#c6f432|#b4e21e|lime/i.test(v) && !/--brand-(soft|line|fg)/.test(v) && !(/gradient/.test(v) && /transparent|rgba|hsla/.test(v))) ctx.onBrand = true
    const hexes = v.match(HEX) || []
    for (const h of hexes) {
      const d = describe(h)
      if (d.neutral && d.light <= 0.3) ctx.inkBg = true
      else if (!d.neutral && d.light < 0.86) ctx.onColor = true
    }
    if (/var\(--(black|text|ink)\)/.test(v)) ctx.inkBg = true
    if (/gradient/.test(v) && hexes.some((h) => describe(h).neutral && describe(h).light <= 0.3)) ctx.darkPanel = true
    if (/gradient/.test(v) && hexes.some((h) => !describe(h).neutral && describe(h).light < 0.86)) ctx.onColor = true
  })
  return ctx
}

function rewrite(value, role, ctx) {
  if (/var\(--dk-/.test(value)) return null
  let mixed = false
  let changed = false
  const out = value.replace(HEX, (hex, _h, offset, whole) => {
    // a literal already used as a var() fallback stays as it is (var(--brand, #c6f432))
    const before = whole.slice(0, offset)
    if (/var\([^()]*,\s*$/.test(before)) return hex
    const m = mapHex(hex, role, ctx)
    if (!m) return hex
    changed = true
    if (typeof m === 'object') {
      mixed = true
      return m.mix
    }
    return m
  })
  let out2 = out
  if (role === 'bg' || role === 'text') {
    out2 = out2.replace(WHITE_WORD, (all, pre) => {
      const m = mapHex('#ffffff', role, ctx)
      if (!m || typeof m === 'object') return all
      changed = true
      return `${pre}${m.replace('#ffffff', 'white')}`
    })
  }
  if (role === 'bg') {
    out2 = out2
      .replace(RGBA_LIGHT, (all, r, g, b, a) => {
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        // white and pale pastel glass; its hue is lost, the dark surface shows through instead
        if (min < 215) return all
        changed = true
        return `rgba(var(--dk-s1-rgb, ${r}, ${g}, ${b}), ${a})`
      })
      .replace(RGBA_WHITE_SPACE, (_all, a) => ((changed = true), `rgba(var(--dk-s1-rgb, 255, 255, 255), ${a})`))
  }
  return changed ? { value: out2, mixed } : null
}

export default function darkTokens() {
  return {
    postcssPlugin: 'qalam-dark-tokens',
    Once(root) {
      const file = root.source?.input?.file || ''
      const shared = SHARED_FILE.test(file)
      if ((!INCLUDE.test(file) && !shared) || SKIP_FILE.test(file)) return
      root.walkRules((rule) => {
        if (/^:root\b/.test(rule.selector.trim()) || /\.theme-paper/.test(rule.selector)) return
        if (shared && !SHARED_RULE.test(rule.selector)) return
        // keyframes steps are rules too; their colours animate between states and stay as written
        if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
        const ctx = ruleContext(rule)
        // inside a lime box every text is ink again: its children's colours read these variables
        if (ctx.onBrand && !shared) {
          const sel = rule.selectors.map((x) => `html[data-theme='dark'] ${x}`).join(',\n')
          rule.cloneAfter({ selector: sel, nodes: [] }).append(
            { prop: '--dk-t1', value: '#0b0b0d' },
            { prop: '--dk-t2', value: '#23270f' },
            { prop: '--dk-t3', value: '#3b4313' },
            { prop: '--brand-fg', value: '#3b5200' },
            { prop: '--dk-lift', value: '100%' },
          )
        }
        rule.each((decl) => {
          if (decl.type !== 'decl') return
          const role = roleOfProp(decl.prop)
          if (!role) return
          const r = rewrite(decl.value, role, { ...ctx, gradient: /gradient\(/.test(decl.value) })
          if (!r) return
          // a custom property can't carry a fallback declaration: old browsers would lose the colour
          if (r.mixed && decl.prop.startsWith('--')) return
          // color-mix() is unknown to older browsers: they keep the plain declaration before it
          if (r.mixed && !decl.prop.startsWith('--')) decl.cloneBefore()
          decl.value = r.value
        })
      })
    },
  }
}
darkTokens.postcss = true
