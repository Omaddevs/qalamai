// «AI dizayn» in the editor: a deck whose templateId is "ai-…" (shared/aiDesign.js) gets a theme
// composed from the studio design system — the type pairing of one design, the background of
// another, the AI's palette and skin tokens. Built once per id and kept.
import { STUDIO } from './studio.js'
import { decodeDesign, luminance, mix, readable } from '../../shared/aiDesign.js'
import { t } from '../i18n/index.js'

const RADIUS = { flat: 0, round: 1.2, glow: 1.4, oval: 2, tall: 0.8, polaroid: 0.3, pill: 2.4, arch: 1.2 }
// palette-bound keys of a studio theme that the AI's palette replaces
const PALETTE_KEYS = ['bg', 'text', 'muted', 'accent', 'accent2', 'onAccent', 'card', 'cardText', 'cardBorder', 'placeholder', 'alt', 'palette', 'page', 'beams', 'cycle']

const cache = new Map()

/** The template for an "ai-…" id, or null when the id is not one. */
export function aiTemplate(id) {
  if (cache.has(id)) return cache.get(id)
  const s = decodeDesign(id)
  if (!s) return null
  const type = STUDIO.find((d) => d.id === s.type) ?? STUDIO[0]
  const back = STUDIO.find((d) => d.id === s.backdrop) ?? STUDIO[0]
  const dark = luminance(s.bg) < 0.25
  // the stored colours were checked on the server; checked again here (an id may be typed by hand)
  const text = readable(s.text, s.bg, 7)
  const accent = readable(s.accent, s.bg, 3)
  const accent2 = readable(s.accent2, s.bg, 3)
  const base = Object.fromEntries(Object.entries(type.theme).filter(([k]) => !PALETTE_KEYS.includes(k)))
  const theme = {
    ...base,
    skin: 'ai',
    decor: 'studio',
    bg: s.bg,
    text,
    muted: mix(text, s.bg, 0.36),
    accent,
    accent2,
    onAccent: luminance(accent) > 0.45 ? '#111111' : '#ffffff',
    card: dark ? 'rgba(255,255,255,.06)' : mix(s.bg, text, 0.045),
    cardText: text,
    cardBorder: dark ? 'rgba(255,255,255,.1)' : s.cards === 'outline' ? mix(s.bg, text, 0.18) : 'transparent',
    radius: RADIUS[s.frame] ?? 1,
    cover: s.cover,
    center: s.cover === 'center',
    frame: s.frame,
    cardStyle: s.cards,
    ruleStyle: s.rules,
    headStyle: s.heads,
    kickerStyle: s.kicker,
    photoStyle: s.photo,
    upper: s.upper,
    placeholder: `linear-gradient(135deg, ${mix(accent, s.bg, 0.78)}, ${mix(accent, s.bg, 0.55)})`,
    motifs: back.theme.motifs,
    fonts: [...new Set([...(type.theme.fonts ?? []), ...(back.theme.fonts ?? []).filter((f) => /Mono/.test(f))])],
  }
  const tpl = {
    id,
    ai: true,
    types: ['Prezentatsiya'],
    cat: type.cat,
    group: type.group,
    pages: type.pages,
    prefer: type.prefer,
    motion: type.motion,
    theme,
    get name() {
      return t('ad.aiDesign')
    },
  }
  cache.set(id, tpl)
  return tpl
}
