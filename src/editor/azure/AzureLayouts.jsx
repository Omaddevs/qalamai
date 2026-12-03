// «Moviy biznes»: the pages of the scripted blue business deck (shared/deckScripts.js → azure).
// Each page is one fixed composition laid out on the whole page in % (measured from the design),
// with its type sizes in cqw, so it looks the same from a thumbnail to full screen. Headings shrink
// with their text (fitSize), as a title in Uzbek or Russian is often longer than in English.
// The pages read only theme variables, so they also draw (in that design's colours) in any template.
import { ArrowUpLeft, ArrowUpRight, CheckCircle, Globe, Info } from '@phosphor-icons/react'
import { t } from '../../i18n/index.js'
import { ImageSlot, T, get } from '../layoutKit.jsx'
import './azure.css'

/* ───────── helpers ───────── */

/** A box at page coordinates (in %). */
const at = (l, tp, w, h) => ({ left: `${l}%`, top: `${tp}%`, width: `${w}%`, ...(h != null ? { height: `${h}%` } : {}) })

/** Lines a text needs at `perLine` characters a line, wrapping at spaces. */
function linesFor(text, perLine) {
  let lines = 1
  let used = 0
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const n = [...word].length
    if (used && used + 1 + n > perLine) {
      lines++
      used = n
    } else used += used ? 1 + n : n
    while (used > perLine) {
      lines++
      used -= perLine
    }
  }
  return lines
}

/**
 * The type size (cqw) at which `text` fits `lines` lines of `width` cqw: from `base` down to `min`.
 * `em` is the font's average character width (Poppins is wide: ~0.58em, capitals ~0.7em).
 */
export function fitSize(text, base, width, lines, { em = 0.58, min = base * 0.5 } = {}) {
  let size = base
  while (size > min && linesFor(text ?? '', Math.max(1, Math.floor(width / (size * em)))) > lines) size *= 0.94
  return Math.round(Math.max(size, min) * 100) / 100
}

const fs = (cqw) => ({ fontSize: `calc(${cqw}cqw * var(--ts))` })
const bs = (cqw) => ({ fontSize: `calc(${cqw}cqw * var(--bs))` })

/** The page header: the deck's field with its mark (on every page but the cover). */
function Brand({ ctx, style }) {
  if (!ctx.slide.brand && !ctx.editable) return null
  return (
    <div className="az-brand" style={style}>
      <span className="az-mark">
        <Globe weight="fill" />
      </span>
      <T ctx={ctx} path="brand" as="span" style={bs(0.85)} />
    </div>
  )
}

/** The small rubric pill under a heading. */
const Tag = ({ ctx, style }) =>
  ctx.slide.tag || ctx.editable ? (
    <div className="az-tag" style={style}>
      <T ctx={ctx} path="tag" as="span" />
    </div>
  ) : null

/** "Page 4" in the top corner of the blue pages. */
const PageNo = ({ ctx }) => (ctx.index != null ? <span className="az-pageno">{t('pm.title', { n: ctx.index + 1 })}</span> : null)

/** A heading sized to its box. */
function Title({ ctx, path = 'title', base, width, lines, min, className = '', style, upper = false }) {
  const size = fitSize(get(ctx.slide, path), base, width, lines, { em: upper ? 0.72 : 0.58, ...(min ? { min } : {}) })
  return <T ctx={ctx} path={path} className={`az-title ${className}`} style={{ ...fs(size), ...style }} />
}

/* ───────── 1 · cover ───────── */

function Cover({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly az az-cover">
      <div className="az-brand on-blue" style={at(5, 6.5, 40)}>
        <span className="az-mark">
          <Globe weight="fill" />
        </span>
        <T ctx={ctx} path="kicker" as="span" style={bs(0.95)} />
      </div>
      <div className="az-col" style={at(5, 17, 40, 70)}>
        <Title ctx={ctx} base={6.6} width={40} lines={4} upper className="az-upper" style={{ lineHeight: 1.08 }} />
        <div className="az-subrow">
          <span className="az-bar" />
          <T ctx={ctx} path="subtitle" className="az-sub" style={bs(2.1)} />
        </div>
      </div>
      <div className="az-cell az-cover-img" style={at(45, 8, 48, 92)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="az-img" />
      </div>
      {(s.badge || ctx.editable) && (
        <div className="az-badge" style={at(75, 50.5, 19.7, 44)}>
          <span className="az-badge-ico">
            <Info weight="fill" />
          </span>
          <T ctx={ctx} path="badge.title" className="az-badge-title" style={fs(fitSize(s.badge?.title, 1.85, 15.5, 2))} />
          <T ctx={ctx} path="badge.text" className="az-badge-text" style={bs(fitSize(s.badge?.text, 1.05, 15.5, 8, { em: 0.55 }))} />
        </div>
      )}
    </div>
  )
}

/* ───────── 2 · mosaic: text left, 2×2 pictures and cards right ───────── */

function Mosaic({ ctx }) {
  const cards = ctx.slide.cards ?? []
  const pic = (i, l, tp) => (
    <div className="az-cell" style={at(l, tp, 22.9, 43)}>
      <ImageSlot ctx={ctx} path={`images.${i}`} frame="round" className="az-img" />
    </div>
  )
  const card = (i, l, tp) =>
    cards[i] ? (
      <div key={`c${i}`} className="az-card az-tile" style={at(l, tp, 22.9, 43)}>
        <T ctx={ctx} path={`cards.${i}.title`} className="az-tile-title" style={fs(fitSize(cards[i].title, 1.9, 18, 2))} />
        <T ctx={ctx} path={`cards.${i}.text`} className="az-tile-text" style={bs(1.05)} />
      </div>
    ) : null
  return (
    <div className="ly az az-mosaic">
      <Brand ctx={ctx} style={at(5, 6.5, 40)} />
      <div className="az-col" style={at(5, 16, 40, 72)}>
        <Title ctx={ctx} base={5.9} width={40} lines={2} />
        <Tag ctx={ctx} />
        <span className="az-grow" />
        <T ctx={ctx} path="lead" className="az-lead" style={bs(1.3)} />
        <T ctx={ctx} path="text" className="az-text" style={bs(0.95)} />
      </div>
      {pic(0, 47.9, 5.8)}
      {card(0, 72.3, 5.8)}
      {card(1, 47.9, 51.5)}
      {pic(1, 72.3, 51.5)}
    </div>
  )
}

/* ───────── 3 · value grid: picture and heading, four figures with notes ───────── */

function ValueGrid({ ctx }) {
  const stats = ctx.slide.stats ?? []
  return (
    <div className="ly az az-valuegrid">
      <Brand ctx={ctx} style={{ ...at(70, 6.5, 25), justifyContent: 'flex-end' }} />
      <div className="az-cell" style={at(5, 5.3, 30, 44.4)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="az-img" />
      </div>
      <div className="az-col az-end" style={at(39.8, 8, 56, 37)}>
        <Title ctx={ctx} base={5.9} width={56} lines={2} />
        <Tag ctx={ctx} />
      </div>
      <div className="az-values" style={{ ...at(5.5, 59, 89.5, 34), '--n': stats.length }}>
        {stats.map((x, i) => (
          <div key={i} className="az-value">
            <T ctx={ctx} path={`stats.${i}.value`} className="az-num" style={fs(2.7)} />
            <T ctx={ctx} path={`stats.${i}.label`} className="az-value-label" style={bs(1.45)} />
            <T ctx={ctx} path={`stats.${i}.text`} className="az-text" style={bs(0.92)} />
            {x.points?.length > 0 && (
              <ul className="az-points" style={bs(0.88)}>
                {x.points.map((_, k) => (
                  <li key={k}>
                    <span className="az-pt">•</span>
                    <T ctx={ctx} path={`stats.${i}.points.${k}`} as="span" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ───────── 4 · segments: centred heading, a row of cards with arrows (blue page) ───────── */

function Segments({ ctx }) {
  const cards = ctx.slide.cards ?? []
  return (
    <div className="ly az az-segments">
      <Brand ctx={ctx} style={at(5, 6.5, 40)} />
      <PageNo ctx={ctx} />
      <div className="az-col az-center" style={at(10, 15, 80, 26)}>
        <Title ctx={ctx} base={5.3} width={80} lines={1} />
        <T ctx={ctx} path="sub" className="az-italic" style={bs(2.3)} />
      </div>
      <div className="az-row" style={{ ...at(5, 48.8, 90, 39.4), '--n': cards.length }}>
        {cards.map((c, i) => (
          <div key={i} className="az-seg">
            <ArrowUpLeft className="az-arrow" weight="regular" />
            {/* the titles of all cards stand on one line, whatever their texts */}
            <span className="az-gap" style={{ height: '4.4cqw' }} />
            <T ctx={ctx} path={`cards.${i}.title`} className="az-seg-title" style={fs(fitSize(c.title, 1.75, 13, 2, { min: 1.2 }))} />
            <T ctx={ctx} path={`cards.${i}.text`} className="az-seg-text" style={bs(1.02)} />
          </div>
        ))}
      </div>
    </div>
  )
}

/* ───────── 5 / 8 · overlay: text left, a tall picture with numbered cards over it ───────── */

function Overlay({ ctx }) {
  const s = ctx.slide
  const cards = s.cards ?? []
  const three = cards.length > 2
  // two cards: the picture is wider and the cards taller; three: a narrower picture, three cards
  const img = three ? at(50, 5.3, 21.6, 88.6) : at(55.5, 6, 29, 87.6)
  const tops = three ? [16.4, 42, 67.6] : [16, 51.5]
  const [cl, cw, ch] = three ? [64.8, 29.7, 22.2] : [63.7, 31.3, 32.4]
  return (
    <div className={`ly az az-overlay ${three ? 'three' : ''}`}>
      <Brand ctx={ctx} style={at(5, 6.5, 40)} />
      <div className="az-col" style={at(5, three ? 14 : 10.5, three ? 40 : 44, three ? 78 : 82)}>
        <Title ctx={ctx} base={5.9} width={three ? 40 : 44} lines={three ? 2 : 3} />
        <Tag ctx={ctx} />
        <span className="az-grow" />
        {three ? (
          <>
            {s.stat && <T ctx={ctx} path="stat.value" className="az-stat-v" style={fs(2.6)} />}
            {s.stat && <T ctx={ctx} path="stat.label" className="az-value-label" style={bs(1.4)} />}
            <T ctx={ctx} path="text" className="az-text" style={bs(0.95)} />
          </>
        ) : (
          <>
            <T ctx={ctx} path="text" className="az-text" style={bs(0.95)} />
            {s.stat && (
              <div className="az-statrow">
                {/* figure and its words as two blocks: a detached page keeps each text in its own box */}
                <div className="az-statline">
                  <T ctx={ctx} path="stat.value" className="az-stat-v" style={fs(2.4)} />
                  <T ctx={ctx} path="stat.label" style={fs(1.45)} />
                </div>
                {(s.note || ctx.editable) && <T ctx={ctx} path="note" className="az-note" style={bs(1.1)} />}
              </div>
            )}
          </>
        )}
      </div>
      <div className="az-cell" style={img}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="az-img" />
      </div>
      {cards.map((c, i) => (
        <div key={i} className="az-card az-over" style={at(cl, tops[i], cw, ch)}>
          <span className="az-over-num" style={fs(three ? 2.1 : 2.9)}>{`${String(i + 1).padStart(2, '0')}.`}</span>
          <T ctx={ctx} path={`cards.${i}.title`} className="az-over-title" style={fs(fitSize(c.title, three ? 1.45 : 1.6, cw - 4, 1))} />
          <T ctx={ctx} path={`cards.${i}.text`} className="az-over-text" style={bs(three ? 0.92 : 1.05)} />
        </div>
      ))}
    </div>
  )
}

/* ───────── 6 · rows: text left, four picture rows right ───────── */

function Rows({ ctx }) {
  const items = ctx.slide.items ?? []
  const n = Math.max(1, items.length)
  const gap = 2.3
  const h = (89.4 - (n - 1) * gap) / n
  return (
    <div className="ly az az-rows">
      <Brand ctx={ctx} style={at(5, 6.5, 40)} />
      <div className="az-col" style={at(5, 14, 42, 74)}>
        <Title ctx={ctx} base={5.9} width={42} lines={2} />
        <Tag ctx={ctx} />
        <span className="az-grow" />
        <T ctx={ctx} path="text" className="az-text" style={{ ...bs(0.95), lineHeight: 1.8 }} />
      </div>
      {items.map((it, i) => (
        <div key={i} className={`az-card az-line ${i === 2 ? 'lite' : ''}`} style={at(55, 5.3 + i * (h + gap), 40, h)}>
          <ImageSlot ctx={ctx} path={`items.${i}.image`} frame="round" className="az-img az-line-img" />
          <div className="az-line-text">
            <T ctx={ctx} path={`items.${i}.title`} className="az-over-title" style={fs(fitSize(it.title, 1.55, 25, 1))} />
            <T ctx={ctx} path={`items.${i}.text`} className="az-over-text" style={bs(1)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── 7 · resources: heading and key idea, two figure cards around a picture (blue page) ───────── */

function Resources({ ctx }) {
  const stats = ctx.slide.stats ?? []
  const stat = (i, l) =>
    stats[i] ? (
      <div className="az-res" style={at(l, 57.3, 28.2, 34.4)}>
        <T ctx={ctx} path={`stats.${i}.value`} className="az-stat-v" style={fs(2.6)} />
        <T ctx={ctx} path={`stats.${i}.title`} className="az-res-title" style={fs(fitSize(stats[i].title, 1.35, 24, 1))} />
        <T ctx={ctx} path={`stats.${i}.text`} className="az-res-text" style={bs(0.98)} />
      </div>
    ) : null
  return (
    <div className="ly az az-resources">
      <Brand ctx={ctx} style={at(5, 6.5, 40)} />
      <div className="az-col" style={at(5, 11, 44, 36)}>
        <Title ctx={ctx} base={5.3} width={44} lines={2} />
        <T ctx={ctx} path="sub" className="az-italic" style={bs(2.1)} />
      </div>
      <span className="az-ring" style={at(55, 9.8, 6.4)}>
        <ArrowUpRight weight="regular" />
      </span>
      <T ctx={ctx} path="lead" className="az-res-lead" style={{ ...at(63.7, 9.5, 31.5), ...fs(fitSize(ctx.slide.lead, 2, 31.5, 3)) }} />
      <div className="az-col" style={at(55, 29, 40, 25)}>
        <T ctx={ctx} path="subhead" className="az-res-sub" style={bs(1.3)} />
        <T ctx={ctx} path="text" className="az-text" style={bs(0.95)} />
      </div>
      {stat(0, 5)}
      <div className="az-cell" style={at(36, 57.3, 28.2, 34.4)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="az-img" />
      </div>
      {stat(1, 66.8)}
    </div>
  )
}

/* ───────── 9 · showcase: heading and a wide picture, three cards with arrows ───────── */

function Showcase({ ctx }) {
  const cards = ctx.slide.cards ?? []
  const n = Math.max(1, cards.length)
  const w = (90 - (n - 1) * 1.9) / n
  return (
    <div className="ly az az-showcase">
      <Brand ctx={ctx} style={at(5, 6.5, 40)} />
      <div className="az-col az-end" style={at(5, 9, 50, 37)}>
        <Title ctx={ctx} base={5.9} width={50} lines={2} />
        <Tag ctx={ctx} />
      </div>
      <div className="az-cell" style={at(60, 10, 35, 35.8)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="az-img" />
      </div>
      {cards.map((c, i) => (
        <div key={i} className="az-card az-show" style={at(5 + i * (w + 1.9), 53.8, w, 38.5)}>
          <ArrowUpLeft className="az-arrow" weight="regular" />
          <span className="az-gap" style={{ height: '4.6cqw' }} />
          <T ctx={ctx} path={`cards.${i}.title`} className="az-over-title" style={fs(fitSize(c.title, 1.6, w - 4, 2))} />
          <T ctx={ctx} path={`cards.${i}.text`} className="az-over-text" style={bs(1.02)} />
        </div>
      ))}
    </div>
  )
}

/* ───────── 10 · closing page: picture, closing lines, a huge "thank you" (blue page) ───────── */

function End({ ctx }) {
  const points = ctx.slide.points ?? []
  return (
    <div className="ly az az-endpage">
      <div className="az-cell" style={at(5.5, 6, 62, 52)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="az-img" />
      </div>
      <div className="az-col az-points-col" style={at(72.5, 12, 23, 46)}>
        {points.map((_, i) => (
          <div key={i} className="az-check">
            <CheckCircle weight="fill" />
            <T ctx={ctx} path={`points.${i}`} as="span" style={bs(1.15)} />
          </div>
        ))}
        {ctx.slide.subtitle ? <T ctx={ctx} path="subtitle" className="az-text" style={bs(1.1)} /> : null}
      </div>
      <Title ctx={ctx} base={12} width={89} lines={1} min={3.6} className="az-thanks" style={at(5.5, 64, 89)} />
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const AZ_RENDER = { mosaic: Mosaic, valuegrid: ValueGrid, segments: Segments, overlay: Overlay, rows: Rows, resources: Resources, showcase: Showcase }

/** The design's own cover and closing page (theme.own in templates.js). */
export const AZ_OWN = { title: Cover, end: End }

/* ───────── sample pages (template previews, "use all pages"), from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}

/** A filled page of one of the scripted types, in the interface language; null for other types. */
export function azSample(type, v = 0) {
  const tag = parts('ly.kicker')[0]
  const cards = pairs('ly.cards.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const [mediaTitle, mediaText] = parts('ly.media.0')
  switch (type) {
    case 'mosaic': {
      const [pt, ptx] = parts('ly.problem.p')
      const [st, stx] = parts('ly.problem.s')
      return { type, title: t('ly.problem.title'), tag, lead: t('ly.summary.text'), text: mediaText, cards: [{ title: pt, text: ptx }, { title: st, text: stx }], images: [null, null] }
    }
    case 'valuegrid': {
      const k = parts('ly.kpi.items')
      const tasks = parts('ly.roadmap.tasks')
      const stats = [0, 1, 2, 3].map((i) => ({ value: k[i * 3 + 1], label: k[i * 3], text: cards[i]?.text ?? '', points: tasks.slice(i * 2, i * 2 + 2) }))
      return { type, title: t('ly.kpi.title'), tag, image: null, stats }
    }
    case 'segments': {
      const feats = pairs('ly.features.items', 'title', 'text')
      return { type, title: t('ly.features.title'), sub: t('ly.stats.text'), cards: [...feats, cards[3]].filter(Boolean).slice(0, 5) }
    }
    case 'overlay': {
      const three = v >= 3
      const [value, label, , note] = parts('ly.bignum')
      return {
        type, title: three ? t('ly.roadmap.title') : parts('ly.media.1')[0], tag, text: three ? t('ly.summary.text') : mediaText,
        stat: { value, label }, ...(three ? {} : { note }), cards: three ? sum.slice(0, 3) : steps.slice(0, 2), image: null,
      }
    }
    case 'rows':
      return { type, title: t('ly.process.title'), tag, text: `${mediaText} ${parts('ly.media.1')[1]} ${t('ly.summary.text')}`, items: steps.slice(0, 4).map((x) => ({ ...x, image: null })) }
    case 'resources': {
      const st = pairs('ly.stats.items', 'value', 'title')
      return { type, title: t('ly.summary.title'), sub: t('ly.stats.text'), lead: t('ly.summary.text'), subhead: mediaTitle, text: mediaText, image: null, stats: st.slice(0, 2).map((x, i) => ({ ...x, text: cards[i].text })) }
    }
    case 'showcase':
      return { type, title: t('ly.matrix.title'), tag, image: null, cards: sum.slice(0, 3) }
    default:
      return null
  }
}
