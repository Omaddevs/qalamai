// «Qizil innovatsiya»: the pages of the scripted crimson corporate deck (shared/deckScripts.js →
// crimson, CRIMSON_SHAPES says what each page holds). Every page is one fixed composition on the
// whole slide in % (measured from the design): misty white ground, crimson accents, serif headings,
// soft white cards, red icon discs and small charts drawn in SVG with real colours (a detached page
// keeps them as vectors). Headings shrink with their text (fitSize).
import { useId } from 'react'
import { ArrowRight, Circle, Star } from '@phosphor-icons/react'
import { t } from '../../i18n/index.js'
import { ImageSlot, T, get } from '../layoutKit.jsx'
import { ICONS } from '../layoutsPro.jsx'
import { at, bs, fitSize, fs } from '../scriptKit.jsx'
import './crimson.css'

const RED = '#a3161f'
const RED_DARK = '#7a0f16'

/* ───────── pieces ───────── */

/** A Phosphor icon by its AI name. */
function Glyph({ name, weight = 'fill' }) {
  const G = ICONS[name] ?? Star
  return <G weight={weight} />
}

/** The deck's round mark: the icon the AI chose for the deck's subject (a trophy for sport …). */
const Mark = ({ ctx }) => <Glyph name={ctx.slide.mark} weight="regular" />

/** A crimson disc with a white icon. */
const Disc = ({ name, className = '', style }) => (
  <span className={`cr-disc ${className}`} style={style}>
    <Glyph name={name} />
  </span>
)

/** Header of the inner pages: brand with its red bar, three section names, the round mark. */
/** light: everything white (on a red or dark band); 'brand': only the brand (it sits on a picture). */
function Header({ ctx, light = false }) {
  const navLight = light === true
  const nav = ctx.slide.nav ?? []
  return (
    <>
      <div className={`cr-brand ${light ? 'light' : ''}`} style={at(3.4, 3.6, 50)}>
        <span className="cr-brand-bar" />
        <T ctx={ctx} path="brand" as="span" className="cr-brand-name" style={fs(1.9)} />
      </div>
      <div className={`cr-nav ${navLight ? 'light' : ''}`} style={at(58, 5, 35)}>
        {nav.map((_, i) => (
          <span key={i} className="cr-nav-item">
            <T ctx={ctx} path={`nav.${i}`} as="span" />
            <Circle weight="fill" />
          </span>
        ))}
      </div>
      <span className={`cr-mark ${navLight ? 'light' : ''}`} style={at(94.2, 4.3, 2.4)}>
        <Mark ctx={ctx} />
      </span>
    </>
  )
}

/** The serif heading and its second line (the design's English title over its Chinese one). */
function Heading({ ctx, l = 3.6, tp = 14, w = 40, base = 3.3, light = false, lead = false }) {
  const size = fitSize(ctx.slide.title, base, w, 2, { em: 0.56 })
  // the lead paragraph flows under the heading, so a heading on two lines pushes it down
  return (
    <div className={`cr-heading ${light ? 'light' : ''}`} style={at(l, tp, w)}>
      <T ctx={ctx} path="title" className="cr-title" style={fs(size)} />
      <T ctx={ctx} path="sub" className="cr-sub" style={fs(fitSize(ctx.slide.sub, 2.1, w, 1, { em: 0.55 }))} />
      {lead && <T ctx={ctx} path="text" className={`cr-lead ${light ? 'light' : ''}`} style={{ marginTop: '1.8cqw', ...bs(0.95) }} />}
    </div>
  )
}

/** A rounded red pill with white text. */
const Pill = ({ ctx, path, className = '', style }) =>
  get(ctx.slide, path) || ctx.editable ? <T ctx={ctx} path={path} as="span" className={`cr-pill ${className}`} style={style} /> : null

/** A picture box that fills its place. */
const Pic = ({ ctx, path = 'image', style, className = '' }) => (
  <div className={`cr-cell ${className}`} style={style}>
    <ImageSlot ctx={ctx} path={path} frame="round" className="cr-img" />
  </div>
)

/** A number from a value like "1 250", "35%", "8 mln" (0 when there is none). */
const numOf = (v) => {
  const m = String(v ?? '').replace(/\s/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : 0
}

/* ───────── small charts (SVG, real colours) ───────── */

function Bars({ items }) {
  const id = useId().replace(/:/g, '')
  const max = Math.max(1, ...items.map((x) => numOf(x.value)))
  const n = Math.max(1, items.length)
  return (
    <svg className="cr-chart" viewBox="0 0 100 60" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={RED_DARK} />
          <stop offset="1" stopColor="#f2c9cd" />
        </linearGradient>
      </defs>
      {items.map((x, i) => {
        const h = Math.max(3, (numOf(x.value) / max) * 46)
        const cx = (100 / n) * (i + 0.5)
        return <rect key={i} x={cx - 1.6} y={52 - h} width="3.2" height={h} rx="1.2" fill={`url(#b${id})`} />
      })}
    </svg>
  )
}

function Donut({ value }) {
  const v = Math.min(100, Math.max(0, Number(value) || 0))
  const r = 38
  const c = 2 * Math.PI * r
  return (
    <svg className="cr-donut" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r={r} fill="none" stroke="#ece6e7" strokeWidth="18" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={RED} strokeWidth="18" strokeDasharray={`${(c * v) / 100} ${c}`} transform="rotate(-90 50 50)" />
      <circle cx="50" cy="50" r="27" fill="#ffffff" />
    </svg>
  )
}

function Area({ points }) {
  const id = useId().replace(/:/g, '')
  const vals = points.map((p) => numOf(p.value))
  const max = Math.max(1, ...vals)
  const min = Math.min(0, ...vals)
  const n = Math.max(2, points.length)
  const xy = vals.map((v, i) => [4 + (92 * i) / (n - 1), 52 - ((v - min) / (max - min || 1)) * 40])
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  return (
    <svg className="cr-chart" viewBox="0 0 100 60" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d7838b" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f6e3e5" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      {[12, 24, 36, 48].map((y) => <line key={y} x1="4" x2="96" y1={y} y2={y} stroke="#ece6e7" strokeWidth="0.3" />)}
      <path d={`${line} L96 56 L4 56 Z`} fill={`url(#a${id})`} />
      <path d={line} fill="none" stroke="#c45a63" strokeWidth="0.6" />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.3" fill={RED_DARK} />)}
    </svg>
  )
}

/* ───────── 1 · cover ───────── */

function Cover({ ctx }) {
  const stats = ctx.slide.stats ?? []
  return (
    <div className="ly cr cr-cover">
      <div className="cr-logo" style={at(3.5, 3, 40)}>
        <span className="cr-mark">
          <Mark ctx={ctx} />
        </span>
        <T ctx={ctx} path="kicker" as="span" style={bs(0.9)} />
      </div>
      <Pic ctx={ctx} className="cr-fade-left" style={at(42, 0, 58, 100)} />
      <div className="cr-col" style={at(3.6, 14, 44, 64)}>
        <T ctx={ctx} path="title" className="cr-cover-title" style={fs(fitSize(ctx.slide.title, 4.6, 44, 2, { em: 0.78 }))} />
        <T ctx={ctx} path="subtitle" className="cr-cover-sub" style={fs(fitSize(ctx.slide.subtitle, 2.5, 44, 2, { em: 0.55 }))} />
        <T ctx={ctx} path="text" className="cr-muted" style={bs(1)} />
        <Pill ctx={ctx} path="tag" className="cr-pill-lg" />
        <div className="cr-cover-stats">
          {stats.map((_, i) => (
            <div key={i} className="cr-cover-stat">
              <span className="cr-dot-ico">
                <Circle weight="fill" />
              </span>
              <T ctx={ctx} path={`stats.${i}.label`} as="span" className="cr-muted" />
              <T ctx={ctx} path={`stats.${i}.value`} as="span" className="cr-red-v" />
            </div>
          ))}
        </div>
      </div>
      <span className="cr-floor" />
    </div>
  )
}

/* ───────── 2 · contents: four numbers with reflections over four cards ───────── */

function Contents({ ctx }) {
  const items = ctx.slide.items ?? []
  const n = Math.max(1, items.length)
  const w = 16.5
  const gap = (94 - n * w) / Math.max(1, n - 1)
  return (
    <div className="ly cr cr-contents">
      <div className="cr-top" style={at(3.4, 8, 60)}>
        <T ctx={ctx} path="title" as="span" className="cr-word" style={fs(fitSize(ctx.slide.title, 3.1, 24, 1, { em: 0.78 }))} />
        <Pill ctx={ctx} path="tag" />
      </div>
      <T ctx={ctx} path="sub" className="cr-tiny" style={{ ...at(3.4, 17, 50), ...bs(0.75) }} />
      <span className="cr-mark" style={at(94.2, 9, 2.4)}>
        <Mark ctx={ctx} />
      </span>
      {items.map((_, i) => {
        const l = 3 + i * (w + gap)
        return (
          <div key={i} className="cr-group">
            <span className="cr-num" style={{ ...at(l + 2, 40, w - 4), ...fs(6.4) }}>
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="cr-num cr-reflect" style={{ ...at(l + 2, 50.5, w - 4), ...fs(6.4) }}>
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="cr-card cr-contents-card" style={at(l, 63.5, w, 26)}>
              <T ctx={ctx} path={`items.${i}.label`} className="cr-caps" style={bs(0.72)} />
              <T ctx={ctx} path={`items.${i}.title`} className="cr-red-title" style={fs(fitSize(items[i].title, 1.6, w - 3, 2))} />
              <T ctx={ctx} path={`items.${i}.text`} className="cr-small" style={bs(0.85)} />
            </div>
          </div>
        )
      })}
      <span className="cr-band" />
    </div>
  )
}

/* ───────── 3 · chapter opener: huge number with its reflection, a picture, a red tab ───────── */

function Opener({ ctx }) {
  const num = String(ctx.slide.num ?? 1).padStart(2, '0')
  return (
    <div className="ly cr cr-opener">
      <div className="cr-top" style={at(3.4, 3, 60)}>
        <T ctx={ctx} path="brand" as="span" className="cr-word" style={fs(2.9)} />
      </div>
      <span className="cr-mark" style={at(94.2, 3.4, 2.4)}>
        <Mark ctx={ctx} />
      </span>
      <Pic ctx={ctx} className="cr-fade-left" style={at(40, 18, 60, 64)} />
      <span className="cr-edge top" style={at(40, 18, 60, 9)} />
      <span className="cr-edge bottom" style={at(40, 73, 60, 9)} />
      <span className="cr-bignum" style={{ ...at(3, 25, 26), ...fs(19) }}>{num}</span>
      <span className="cr-bignum cr-reflect short" style={{ ...at(3, 50, 26), ...fs(19) }}>{num}</span>
      <div className="cr-col" style={at(30.5, 28, 22, 40)}>
        <T ctx={ctx} path="kicker" className="cr-kicker" style={fs(1.9)} />
        <T ctx={ctx} path="title" className="cr-op-title" style={fs(fitSize(ctx.slide.title, 2.6, 22, 3))} />
        <T ctx={ctx} path="text" className="cr-muted" style={bs(0.95)} />
      </div>
      <div className="cr-tab" style={at(0, 83, 16.5, 7)}>
        <T ctx={ctx} path="label" as="span" style={bs(1.05)} />
      </div>
      <T ctx={ctx} path="note" className="cr-muted cr-tabnote" style={{ ...at(18.5, 85, 60), ...bs(0.9) }} />
    </div>
  )
}

/* ───────── 4 · trio: three picture columns with red discs ───────── */

function Trio({ ctx }) {
  const cards = ctx.slide.cards ?? []
  return (
    <div className="ly cr cr-trio">
      <Header ctx={ctx} />
      {cards.map((c, i) => {
        const l = 4 + i * 32.2
        return (
          <div key={i} className="cr-group">
            <Pic ctx={ctx} path={`cards.${i}.image`} className="cr-photo" style={at(l, 16, 27, 32)} />
            <Disc name={c.icon} style={at(l, 55.5, 5.2)} />
            <div style={at(l + 6.8, 56.5, 20)}>
              <T ctx={ctx} path={`cards.${i}.label`} className="cr-muted" style={bs(0.85)} />
              <T ctx={ctx} path={`cards.${i}.title`} className="cr-ink-title" style={fs(fitSize(c.title, 1.35, 20, 1))} />
            </div>
            <span className="cr-rule" style={at(l, 68, 27)} />
            <T ctx={ctx} path={`cards.${i}.text`} className="cr-small" style={{ ...at(l, 71, 27), ...bs(0.88) }} />
            <span className="cr-redbar" style={at(l + 19, 84, 8)} />
          </div>
        )
      })}
      <div className="cr-tab" style={at(6, 93, 19, 7)}>
        <T ctx={ctx} path="label" as="span" style={bs(1)} />
      </div>
      <T ctx={ctx} path="note" className="cr-muted cr-tabnote" style={{ ...at(27, 95, 60), ...bs(0.8) }} />
    </div>
  )
}

/* ───────── 5 · dashboard: three points, a pair of shares, bars, a donut ───────── */

function Dashboard({ ctx }) {
  const s = ctx.slide
  const items = s.items ?? []
  const bars = s.bars?.items ?? []
  return (
    <div className="ly cr cr-dashboard">
      <Header ctx={ctx} />
      <Heading ctx={ctx} tp={15} w={31} />
      {items.map((it, i) => (
        <div key={i} className="cr-iconrow" style={at(3.6, 36 + i * 20.5, 30)}>
          <span className="cr-square">
            <Glyph name={it.icon} weight="regular" />
          </span>
          <div>
            <T ctx={ctx} path={`items.${i}.title`} className="cr-red-title" style={fs(1.2)} />
            <T ctx={ctx} path={`items.${i}.text`} className="cr-small" style={bs(0.82)} />
          </div>
        </div>
      ))}
      <div className="cr-card cr-pad" style={at(36, 15, 28, 23.5)}>
        <T ctx={ctx} path="pair.caption" className="cr-caption" style={bs(0.85)} />
        <div className="cr-pair">
          {(s.pair?.stats ?? []).map((_, i) => (
            <div key={i} className="cr-person">
              <Glyph name="users" />
              <div>
                <T ctx={ctx} path={`pair.stats.${i}.value`} className="cr-ink-v" style={fs(1.6)} />
                <T ctx={ctx} path={`pair.stats.${i}.label`} className="cr-tiny" style={bs(0.7)} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="cr-card cr-pad" style={at(36, 41.5, 28, 49)}>
        <T ctx={ctx} path="bars.caption" className="cr-caption" style={bs(0.85)} />
        <div className="cr-chartbox">
          <Bars items={bars} />
        </div>
        <div className="cr-barlabels">
          {bars.map((_, i) => (
            <span key={i}>
              <T ctx={ctx} path={`bars.items.${i}.value`} as="span" className="cr-ink-v" style={bs(0.75)} />
              <T ctx={ctx} path={`bars.items.${i}.label`} as="span" className="cr-tiny" style={bs(0.68)} />
            </span>
          ))}
        </div>
      </div>
      <div className="cr-card cr-pad cr-center" style={at(67, 15, 29, 75.5)}>
        <T ctx={ctx} path="donut.caption" className="cr-caption" style={bs(0.85)} />
        <div className="cr-donutbox">
          <Donut value={s.donut?.value} />
          {/* the figure in its own tight box, so a detached page keeps it centred */}
          <span className="cr-donut-v">
            <span style={fs(2.8)}>{`${Number(s.donut?.value) || 0}%`}</span>
          </span>
        </div>
        <T ctx={ctx} path="donut.label" as="span" className="cr-pill" />
        <T ctx={ctx} path="donut.text" className="cr-small" style={bs(0.85)} />
      </div>
    </div>
  )
}

/* ───────── 6 · side panel: a red-toned picture on the left, tiles and a timeline ───────── */

function SidePanel({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-sidepanel">
      <Pic ctx={ctx} className="cr-tinted" style={at(0, 0, 37, 100)} />
      <span className="cr-tint" style={at(0, 0, 37, 100)} />
      <Header ctx={ctx} light="brand" />
      {(s.tiles ?? []).map((x, i) => (
        <div key={i} className="cr-card cr-tile" style={at(38.5 + i * 11.2, 17, 9.4, 17)}>
          <Glyph name={x.icon} weight="regular" />
          <T ctx={ctx} path={`tiles.${i}.code`} className="cr-ink-v" style={fs(1.3)} />
          <T ctx={ctx} path={`tiles.${i}.label`} className="cr-tiny" style={bs(0.62)} />
        </div>
      ))}
      <div className="cr-col" style={at(73.5, 17, 23, 20)}>
        <Pill ctx={ctx} path="tag" />
        <T ctx={ctx} path="title" className="cr-ink-title" style={{ marginTop: '1cqw', ...fs(fitSize(s.title, 1.6, 23, 2)) }} />
        <T ctx={ctx} path="text" className="cr-small" style={bs(0.82)} />
      </div>
      <span className="cr-vline" style={at(53.4, 47, 0.1, 36)} />
      {(s.steps ?? []).map((x, i) => (
        <div key={i} className="cr-group">
          <Disc name={x.icon} style={at(51.2, 43 + i * 19.5, 4.6)} />
          <div style={at(57.5, 44 + i * 19.5, 10)}>
            <T ctx={ctx} path={`steps.${i}.title`} className="cr-ink-title" style={fs(1.05)} />
            <T ctx={ctx} path={`steps.${i}.sub`} className="cr-tiny" style={bs(0.68)} />
          </div>
          <T ctx={ctx} path={`steps.${i}.text`} className="cr-small cr-line" style={{ ...at(68.5, 44.5 + i * 19.5, 28), ...bs(0.82) }} />
        </div>
      ))}
    </div>
  )
}

/* ───────── 7 · market: heading card with figures, an area chart, two progress cards ───────── */

function Market({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-market">
      <Header ctx={ctx} />
      <div className="cr-card" style={at(3.6, 11, 40.5, 81)} />
      <Heading ctx={ctx} l={5.2} tp={15} w={37} lead />
      {(s.icons ?? []).map((x, i) => (
        <div key={i} className="cr-roundico" style={at(5.2 + i * 10.8, 48, 6.4)}>
          <Glyph name={x.icon} weight="regular" />
          <T ctx={ctx} path={`icons.${i}.label`} className="cr-tiny" style={bs(0.68)} />
        </div>
      ))}
      {(s.stats ?? []).map((_, i) => (
        <div key={i} className="cr-statline" style={at(5.2, 67 + i * 12.5, 37)}>
          <T ctx={ctx} path={`stats.${i}.value`} className="cr-ink-v" style={fs(2)} />
          <T ctx={ctx} path={`stats.${i}.label`} className="cr-small" style={bs(0.8)} />
          <Pill ctx={ctx} path={`stats.${i}.tag`} className="cr-pill-dark" />
        </div>
      ))}
      <div className="cr-card cr-pad" style={at(47, 11, 49, 51)}>
        <div className="cr-chart-head">
          <T ctx={ctx} path="chart.tag" as="span" className="cr-flag" />
          <div className="cr-right">
            <T ctx={ctx} path="chart.value" className="cr-ink-v" style={fs(1.8)} />
            <T ctx={ctx} path="chart.label" className="cr-tiny" style={bs(0.7)} />
          </div>
        </div>
        <div className="cr-chartbox">
          <Area points={s.chart?.points ?? []} />
        </div>
        <div className="cr-barlabels">
          {(s.chart?.points ?? []).map((_, i) => (
            <T key={i} ctx={ctx} path={`chart.points.${i}.label`} as="span" className="cr-tiny" style={bs(0.68)} />
          ))}
        </div>
      </div>
      {(s.progress ?? []).map((p, i) => (
        <div key={i} className="cr-card cr-pad" style={at(47 + i * 25.5, 66, 23.5, 26)}>
          <T ctx={ctx} path={`progress.${i}.label`} className="cr-caption" style={bs(0.85)} />
          <div className="cr-progress">
            <span style={{ width: `${Number(p.value) || 0}%` }} />
          </div>
          <div className="cr-progress-row">
            <T ctx={ctx} path={`progress.${i}.note`} as="span" className="cr-tiny" style={bs(0.7)} />
            <span className="cr-ink-v" style={fs(1)}>{`${Number(p.value) || 0}%`}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── 8 · spotlight: heading, tiles and points left; a big picture; a word strip ───────── */

function Spotlight({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-spotlight">
      <Header ctx={ctx} />
      <Heading ctx={ctx} l={4} tp={15} w={30} lead />
      {(s.tiles ?? []).map((_, i) => (
        <div key={i} className="cr-card cr-minitile" style={at(4 + i * 9, 48, 7.4, 11)}>
          <T ctx={ctx} path={`tiles.${i}.value`} className="cr-ink-v" style={fs(1.15)} />
          <T ctx={ctx} path={`tiles.${i}.label`} className="cr-tiny" style={bs(0.62)} />
        </div>
      ))}
      {(s.points ?? []).map((x, i) => (
        <div key={i} className="cr-iconrow" style={at(4, 63 + i * 9.5, 29)}>
          <span className="cr-square sm">
            <Glyph name={x.icon} weight="fill" />
          </span>
          <T ctx={ctx} path={`points.${i}.text`} className="cr-small" style={bs(0.85)} />
        </div>
      ))}
      <Pic ctx={ctx} className="cr-shadowed" style={at(36, 17, 61, 66)} />
      <div className="cr-strip" style={at(0, 85, 100, 15)} />
      <T ctx={ctx} path="word" className="cr-bigword" style={{ ...at(4, 87, 32), ...fs(fitSize(s.word, 4.4, 32, 1, { em: 0.72 })) }} />
      {(s.marks ?? []).map((m, i) => (
        <div key={i} className="cr-markrow" style={at(38 + i * 18, 88.5, 17)}>
          <Glyph name={m.icon} weight="light" />
          <div>
            <T ctx={ctx} path={`marks.${i}.label`} className="cr-caps" style={bs(0.68)} />
            <T ctx={ctx} path={`marks.${i}.title`} className="cr-ink-title" style={bs(0.9)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── 9 · lineup: heading, a big centre picture, four cards on a red band ───────── */

function Lineup({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-lineup">
      <Header ctx={ctx} />
      <Pic ctx={ctx} className="cr-fade-all" style={at(30, 18, 58, 62)} />
      <Heading ctx={ctx} tp={15} w={34} lead />
      {(s.icons ?? []).map((x, i) => (
        <div key={i} className="cr-roundico sm" style={at(3.6 + i * 8.6, 47, 5)}>
          <Glyph name={x.icon} weight="regular" />
          <T ctx={ctx} path={`icons.${i}.label`} className="cr-tiny" style={bs(0.62)} />
        </div>
      ))}
      <span className="cr-band" style={at(0, 90, 100, 10)} />
      {(s.cards ?? []).map((c, i) => (
        <div key={i} className="cr-card cr-pad cr-lineup-card" style={at(3 + i * 23.8, 77.5, 22, 15.5)}>
          <T ctx={ctx} path={`cards.${i}.title`} className="cr-red-title" style={fs(fitSize(c.title, 1.2, 15, 1))} />
          <T ctx={ctx} path={`cards.${i}.text`} className="cr-small" style={bs(0.8)} />
          <Disc name={c.icon} className="sm cr-corner" />
        </div>
      ))}
    </div>
  )
}

/* ───────── 10 · hub: two cards, a centre circle with three discs, two ribbons, a figure strip ───────── */

function Hub({ ctx }) {
  const s = ctx.slide
  const glyphs = s.glyphs ?? []
  const spots = [[53, 19], [40.5, 58.5], [63.5, 58.5]]
  return (
    <div className="ly cr cr-hub">
      <Header ctx={ctx} />
      {(s.cards ?? []).map((c, i) => (
        <div key={i} className="cr-card cr-pad" style={at(4, 19 + i * 31, 31, 27)}>
          <div className="cr-iconrow">
            <span className="cr-softdisc">
              <Glyph name={c.icon} weight="fill" />
            </span>
            <div>
              <T ctx={ctx} path={`cards.${i}.title`} className="cr-red-title" style={fs(1.15)} />
              <T ctx={ctx} path={`cards.${i}.label`} className="cr-tiny" style={bs(0.68)} />
            </div>
          </div>
          <T ctx={ctx} path={`cards.${i}.text`} className="cr-small" style={{ marginTop: '1.4cqw', ...bs(0.82) }} />
        </div>
      ))}
      <span className="cr-halo" style={at(39, 18, 30)} />
      <div className="cr-centre" style={at(46.5, 37, 15)}>
        <T ctx={ctx} path="center.sub" className="cr-tiny" style={bs(0.8)} />
        <T ctx={ctx} path="center.title" className="cr-red-title" style={fs(1.4)} />
      </div>
      {(s.ribbons ?? []).map((_, i) => (
        <div key={i} className="cr-ribbon" style={at(62, 29 + i * 25, 38, 18)}>
          <T ctx={ctx} path={`ribbons.${i}`} style={bs(0.9)} />
        </div>
      ))}
      {spots.map(([l, tp], i) => (
        <Disc key={i} name={glyphs[i]} className="lg" style={at(l, tp, 7)} />
      ))}
      <div className="cr-redblock" style={at(0, 81, 30, 19)}>
        <T ctx={ctx} path="stat.value" className="cr-white-v" style={fs(2.6)} />
        <T ctx={ctx} path="stat.label" className="cr-caps light" style={bs(0.72)} />
        <T ctx={ctx} path="stat.text" className="cr-tiny light" style={bs(0.72)} />
      </div>
      <div style={at(34, 83, 18)}>
        <T ctx={ctx} path="stat2.value" className="cr-red-v" style={fs(2.2)} />
        <T ctx={ctx} path="stat2.label" className="cr-caps" style={bs(0.72)} />
        <T ctx={ctx} path="stat2.text" className="cr-tiny" style={bs(0.72)} />
      </div>
      <div className="cr-tags" style={at(56, 86, 40)}>
        {(s.tags ?? []).map((_, i) => (
          <T key={i} ctx={ctx} path={`tags.${i}`} as="span" className="cr-ink-title" style={bs(0.85)} />
        ))}
      </div>
      <T ctx={ctx} path="note" className="cr-tiny" style={{ ...at(56, 91.5, 40), ...bs(0.72) }} />
    </div>
  )
}

/* ───────── 11 · hex cards: a red picture band with the heading, four cards with hexagon icons ───────── */

function HexCards({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-hexcards">
      <Pic ctx={ctx} className="cr-band-img" style={at(0, 0, 100, 38)} />
      <span className="cr-tint wide" style={at(0, 0, 100, 38)} />
      <Header ctx={ctx} light />
      <Heading ctx={ctx} tp={15} w={60} light />
      {(s.cards ?? []).map((c, i) => {
        const l = 4 + i * 23.8
        return (
          <div key={i} className="cr-group">
            <div className="cr-card cr-pad cr-hexcard" style={at(l, 51, 20.6, 41)}>
              <T ctx={ctx} path={`cards.${i}.title`} className="cr-red-title" style={fs(fitSize(c.title, 1.4, 17, 1))} />
              <T ctx={ctx} path={`cards.${i}.label`} className="cr-tiny" style={bs(0.68)} />
              <T ctx={ctx} path={`cards.${i}.text`} className="cr-small" style={{ marginTop: '0.8cqw', ...bs(0.8) }} />
              <span className="cr-dash" />
            </div>
            <span className="cr-hex" style={at(l + 7.2, 44, 6.4)}>
              <Glyph name={c.icon} weight="regular" />
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ───────── 12 · orbit: a round picture in a halo, four discs and four figures around it ───────── */

function Orbit({ ctx }) {
  const stats = ctx.slide.stats ?? []
  const spots = [[23.6, 22, 8, 22], [67.4, 22, 79, 22], [23.6, 63, 8, 63], [67.4, 63, 79, 63]]
  return (
    <div className="ly cr cr-orbit">
      <Header ctx={ctx} />
      <span className="cr-halo big" style={at(31, 14, 38)} />
      <Pic ctx={ctx} className="cr-round" style={at(37, 24.5, 26)} />
      {stats.map((x, i) => {
        const [dl, dt, tl, tt] = spots[i]
        return (
          <div key={i} className="cr-group">
            <Disc name={x.icon} className="xl" style={at(dl, dt, 9)} />
            <div className={`cr-orbit-stat ${i % 2 ? 'right' : ''}`} style={at(tl, tt, 15)}>
              <T ctx={ctx} path={`stats.${i}.tag`} as="span" className="cr-pill cr-pill-dark" />
              <T ctx={ctx} path={`stats.${i}.value`} className="cr-ink-v" style={fs(1.7)} />
              <T ctx={ctx} path={`stats.${i}.label`} className="cr-tiny" style={bs(0.75)} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ───────── 13 · banner: a wide picture with the heading, a lead, a word strip ───────── */

function Banner({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-banner">
      <Pic ctx={ctx} className="cr-band-img" style={at(0, 10, 100, 46)} />
      <span className="cr-mist" style={at(0, 10, 55, 46)} />
      <Header ctx={ctx} />
      <Heading ctx={ctx} tp={16} w={40} />
      <Disc name={s.lead?.icon} className="lg" style={at(3.8, 60, 5.6)} />
      <div style={at(11.2, 61, 60)}>
        <T ctx={ctx} path="lead.title" className="cr-ink-title" style={fs(1.4)} />
        <T ctx={ctx} path="lead.text" className="cr-small" style={bs(0.88)} />
      </div>
      <T ctx={ctx} path="text" className="cr-small" style={{ ...at(3.8, 73, 72), ...bs(0.82) }} />
      <span className="cr-rule" style={at(3.8, 83, 92)} />
      <T ctx={ctx} path="word" className="cr-bigword" style={{ ...at(3.8, 86, 26), ...fs(fitSize(s.word, 4.2, 22, 1, { em: 0.72 })) }} />
      {(s.marks ?? []).map((m, i) => (
        <div key={i} className="cr-markrow" style={at(32 + i * 22.5, 87, 20)}>
          <Glyph name={m.icon} weight="light" />
          <div>
            <T ctx={ctx} path={`marks.${i}.label`} className="cr-caps" style={bs(0.68)} />
            <T ctx={ctx} path={`marks.${i}.title`} className="cr-ink-title" style={bs(0.9)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── 14 · focus: a picture left, heading, three figures and two cards right ───────── */

function Focus({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-focus">
      <Header ctx={ctx} />
      <Pic ctx={ctx} className="cr-fade-all" style={at(5, 18, 46, 74)} />
      <Heading ctx={ctx} l={56} tp={15} w={40} lead />
      <div className="cr-dots" style={at(56, 47.5, 40)}>
        {(s.stats ?? []).map((_, i) => (
          <span key={i}>
            <span className="cr-dot" />
            <T ctx={ctx} path={`stats.${i}.value`} as="span" className="cr-ink-v" style={bs(0.95)} />
            <T ctx={ctx} path={`stats.${i}.label`} as="span" className="cr-tiny" style={bs(0.7)} />
          </span>
        ))}
      </div>
      {(s.cards ?? []).map((c, i) => (
        <div key={i} className="cr-card cr-pad" style={at(56 + i * 21, 61, 18.6, 23)}>
          <T ctx={ctx} path={`cards.${i}.title`} className="cr-red-title" style={fs(fitSize(c.title, 1.15, 15, 2))} />
          <T ctx={ctx} path={`cards.${i}.label`} className="cr-tiny" style={bs(0.68)} />
          <T ctx={ctx} path={`cards.${i}.text`} className="cr-small" style={{ marginTop: '0.8cqw', ...bs(0.8) }} />
        </div>
      ))}
    </div>
  )
}

/* ───────── 15 · services: heading, three red tiles with cards, three small heads, a picture ───────── */

function Services({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-services">
      <Header ctx={ctx} />
      <Pic ctx={ctx} className="cr-fade-left" style={at(58, 33, 41, 60)} />
      <span className="cr-edge bottom" style={at(58, 83, 41, 10)} />
      <Heading ctx={ctx} tp={15} w={52} lead />
      {(s.tops ?? []).map((_, i) => (
        <div key={i} className="cr-top3" style={at(63.5 + i * 11.4, 20, 10.5)}>
          <T ctx={ctx} path={`tops.${i}.title`} className="cr-red-title" style={fs(1.05)} />
          <T ctx={ctx} path={`tops.${i}.label`} className="cr-tiny" style={bs(0.65)} />
        </div>
      ))}
      {(s.cards ?? []).map((c, i) => {
        const l = 4.5 + i * 18
        return (
          <div key={i} className="cr-group">
            <span className="cr-cube" style={at(l + 2.8, 44, 8.2)}>
              <Glyph name={c.icon} weight="regular" />
            </span>
            <span className="cr-sidebar" style={at(l, 65, 0.9, 19)} />
            <div style={at(l + 1.8, 65.5, 14.4)}>
              <T ctx={ctx} path={`cards.${i}.title`} className="cr-red-title" style={fs(fitSize(c.title, 1.05, 14, 2))} />
              <T ctx={ctx} path={`cards.${i}.label`} className="cr-tiny" style={bs(0.65)} />
              <T ctx={ctx} path={`cards.${i}.text`} className="cr-small" style={{ marginTop: '0.6cqw', ...bs(0.78) }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ───────── 16 · half picture: text panel left, a picture right ───────── */

function HalfImage({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-halfimage">
      <span className="cr-panel" style={at(0, 0, 52, 100)} />
      <Pic ctx={ctx} className="cr-plain" style={at(52, 0, 48, 100)} />
      <Header ctx={ctx} />
      <Heading ctx={ctx} tp={15} w={44} lead />
      <div className="cr-statline" style={at(3.6, 50, 46)}>
        <div>
          <T ctx={ctx} path="stat.value" className="cr-red-v" style={fs(1.8)} />
          <T ctx={ctx} path="stat.label" className="cr-tiny" style={bs(0.7)} />
        </div>
        {(s.tags ?? []).map((_, i) => (
          <span key={i} className="cr-tagpair">
            <T ctx={ctx} path={`tags.${i}.label`} as="span" className="cr-flag sq" />
            <T ctx={ctx} path={`tags.${i}.value`} as="span" className="cr-tiny" style={bs(0.75)} />
          </span>
        ))}
      </div>
      <span className="cr-rule" style={at(3.6, 66, 45)} />
      <T ctx={ctx} path="closing" className="cr-title" style={{ ...at(3.6, 72, 46), ...fs(fitSize(s.closing, 3.1, 46, 2, { em: 0.56 })) }} />
    </div>
  )
}

/* ───────── 17 · cooperate: a slanted picture bottom left, figures and heading right ───────── */

function Coop({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-coop">
      <Pic ctx={ctx} className="cr-slant" style={at(0, 28, 60, 72)} />
      <Header ctx={ctx} />
      <div className="cr-statline" style={at(3.6, 17, 40)}>
        <div>
          <T ctx={ctx} path="stat.value" className="cr-red-v" style={fs(1.9)} />
          <T ctx={ctx} path="stat.label" className="cr-tiny" style={bs(0.7)} />
        </div>
        {(s.tags ?? []).map((_, i) => (
          <T key={i} ctx={ctx} path={`tags.${i}`} as="span" className={`cr-flag sq ${i ? 'ink' : ''}`} />
        ))}
      </div>
      <Heading ctx={ctx} l={53} tp={15} w={43} lead />
      {(s.stats ?? []).map((_, i) => (
        <div key={i} style={at(53 + i * 13, 46, 12)}>
          <T ctx={ctx} path={`stats.${i}.value`} className="cr-red-v" style={fs(1.9)} />
          <T ctx={ctx} path={`stats.${i}.label`} className="cr-caps ink" style={bs(0.7)} />
          <T ctx={ctx} path={`stats.${i}.text`} className="cr-tiny" style={bs(0.66)} />
        </div>
      ))}
      <span className="cr-greyblock" style={at(60, 59, 40, 41)} />
    </div>
  )
}

/* ───────── 18 · talent: a red panel with heading and figures, a picture, three points ───────── */

function Talent({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cr cr-talent">
      <span className="cr-redpanel" style={at(0, 0, 100, 61)} />
      <Pic ctx={ctx} className="cr-fade-left" style={at(48, 6, 52, 55)} />
      <Header ctx={ctx} light />
      <Heading ctx={ctx} tp={15} w={44} light lead />
      {(s.stats ?? []).map((_, i) => (
        <div key={i} style={at(3.6 + i * 13, 45, 12)}>
          <T ctx={ctx} path={`stats.${i}.value`} className="cr-white-v" style={fs(1.9)} />
          <T ctx={ctx} path={`stats.${i}.label`} className="cr-caps light" style={bs(0.68)} />
          <T ctx={ctx} path={`stats.${i}.text`} className="cr-tiny light" style={bs(0.66)} />
        </div>
      ))}
      {(s.points ?? []).map((p, i) => (
        <div key={i} style={at(3.8 + i * 33.3, 66, 29)}>
          <Disc name={p.icon} />
          <T ctx={ctx} path={`points.${i}.title`} className="cr-ink-title" style={{ marginTop: '1.2cqw', ...fs(fitSize(p.title, 1.3, 29, 1)) }} />
          <T ctx={ctx} path={`points.${i}.text`} className="cr-small" style={bs(0.82)} />
        </div>
      ))}
    </div>
  )
}

/* ───────── closing page: the cover's composition ───────── */

function End({ ctx }) {
  return (
    <div className="ly cr cr-cover cr-end">
      <div className="cr-logo" style={at(3.5, 3, 40)}>
        <span className="cr-mark">
          <Mark ctx={ctx} />
        </span>
        <T ctx={ctx} path="brand" as="span" style={bs(0.9)} />
      </div>
      <Pic ctx={ctx} className="cr-fade-left" style={at(42, 0, 58, 100)} />
      <div className="cr-col" style={at(3.6, 22, 44, 56)}>
        <T ctx={ctx} path="title" className="cr-cover-title" style={fs(fitSize(ctx.slide.title, 4.6, 44, 2, { em: 0.78 }))} />
        <T ctx={ctx} path="subtitle" className="cr-cover-sub" style={fs(fitSize(ctx.slide.subtitle, 2.5, 44, 2, { em: 0.55 }))} />
        <T ctx={ctx} path="text" className="cr-muted" style={bs(1)} />
        <Pill ctx={ctx} path="tag" className="cr-pill-lg" />
        <span className="cr-arrow">
          <ArrowRight weight="bold" />
        </span>
      </div>
      <span className="cr-floor" />
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const CR_RENDER = {
  contents: Contents, opener: Opener, trio: Trio, dashboard: Dashboard, sidepanel: SidePanel, market: Market, spotlight: Spotlight,
  lineup: Lineup, hub: Hub, hexcards: HexCards, orbit: Orbit, banner: Banner, focus: Focus, services: Services, halfimage: HalfImage,
  coop: Coop, talent: Talent,
}

/** The design's own cover and closing page (theme.own in templates.js). */
export const CR_OWN = { title: Cover, end: End }

/* ───────── sample pages, built from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}
const ICON_ROW = ['idea', 'target', 'growth', 'users', 'shield', 'rocket', 'globe', 'star']

/** A filled page of one of the crimson types, in the interface language; null for other types. */
export function crSample(type) {
  const cards = pairs('ly.cards.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const feats = pairs('ly.features.items', 'title', 'text')
  const kpi = parts('ly.kpi.items') // label|value|delta …
  const k = (i) => ({ label: kpi[i * 3], value: kpi[i * 3 + 1] })
  const [mediaTitle, mediaText] = parts('ly.media.0')
  const tag = parts('ly.kicker')[0]
  const sub = t('ly.stats.text')
  const icon = (i) => ICON_ROW[i % ICON_ROW.length]
  const chart = pairs('ly.chart.items', 'label', 'value')
  switch (type) {
    case 'contents':
      return { type, title: t('ly.agenda.title'), tag, sub: mediaText, items: parts('ly.agenda.items').slice(0, 4).map((title, i) => ({ label: steps[i]?.title ?? '', title, text: cards[i]?.text ?? '' })) }
    case 'opener':
      return { type, kicker: mediaTitle, title: steps[0].title, text: mediaText, label: tag, note: sub, image: null, num: 1 }
    case 'trio':
      return { type, cards: cards.slice(0, 3).map((c, i) => ({ label: steps[i].title, title: c.title, text: mediaText, icon: icon(i), image: null })), label: tag, note: sub }
    case 'dashboard':
      return {
        type, title: t('ly.kpi.title'), sub, items: sum.map((x, i) => ({ ...x, icon: icon(i) })),
        pair: { caption: t('ly.stats.title'), stats: [{ value: '60%', label: cards[0].title }, { value: '40%', label: cards[1].title }] },
        bars: { caption: t('ly.chart.title'), items: chart.slice(0, 5) },
        donut: { caption: t('ly.chart.shareTitle'), value: 46, label: tag, text: t('ly.chart.shareText') },
      }
    case 'sidepanel':
      return { type, tiles: ['AI', 'R&D', 'KPI'].map((code, i) => ({ code, label: cards[i].title, icon: icon(i + 3) })), tag, title: mediaTitle, text: sub, steps: steps.slice(0, 3).map((x, i) => ({ ...x, sub: cards[i].title, icon: icon(i) })), image: null }
    case 'market':
      return {
        type, title: t('ly.chart.title'), sub, text: mediaText, icons: cards.slice(0, 3).map((c, i) => ({ label: c.title, icon: icon(i) })),
        stats: [{ ...k(1), tag }, { ...k(3), tag }], chart: { tag: t('ly.chart.title'), value: k(0).value, label: k(0).label, points: chart.slice(0, 5) },
        progress: [{ label: k(2).label, value: 72, note: sub }, { label: k(4).label, value: 54, note: sub }],
      }
    case 'spotlight':
      return { type, title: t('ly.summary.title'), sub, text: mediaText, tiles: [0, 1, 2].map((i) => ({ value: k(i).value, label: k(i).label })), points: sum.slice(0, 2).map((x, i) => ({ text: x.text, icon: icon(i) })), word: tag.split(' ')[0].toUpperCase(), marks: cards.slice(0, 2).map((c, i) => ({ label: steps[i].title, title: c.title, icon: icon(i + 2) })), image: null }
    case 'lineup':
      return { type, title: t('ly.features.title'), sub, text: mediaText, icons: cards.slice(0, 3).map((c, i) => ({ label: c.title, icon: icon(i) })), cards: feats.slice(0, 4).map((x, i) => ({ ...x, icon: icon(i + 1) })), image: null }
    case 'hub':
      return {
        type, cards: sum.slice(0, 2).map((x, i) => ({ ...x, label: steps[i].title, icon: icon(i) })), center: { sub: tag, title: mediaTitle }, ribbons: [mediaText, t('ly.summary.text')], glyphs: [icon(3), icon(4), icon(5)],
        stat: { value: k(1).value, label: k(1).label, text: sub }, stat2: { value: k(2).value, label: k(2).label, text: sub }, tags: steps.slice(0, 3).map((x) => x.title), note: mediaText,
      }
    case 'hexcards':
      return { type, title: t('ly.cards.title'), sub, image: null, cards: cards.map((c, i) => ({ ...c, label: steps[i]?.title ?? '', text: mediaText, icon: icon(i) })) }
    case 'orbit':
      return { type, image: null, stats: [0, 1, 2, 3].map((i) => ({ tag: steps[i].title, value: k(i).value, label: k(i).label, icon: icon(i) })) }
    case 'banner':
      return { type, title: mediaTitle, sub, image: null, lead: { title: t('ly.summary.title'), text: t('ly.summary.text'), icon: 'idea' }, text: `${mediaText} ${parts('ly.media.1')[1]}`, word: tag.split(' ')[0].toUpperCase(), marks: cards.slice(0, 3).map((c, i) => ({ label: steps[i].title, title: c.title, icon: icon(i) })) }
    case 'focus':
      return { type, title: t('ly.roadmap.title'), sub, text: mediaText, image: null, stats: [0, 1, 2].map((i) => k(i)), cards: sum.slice(0, 2).map((x, i) => ({ ...x, label: steps[i].title })) }
    case 'services':
      return { type, title: t('ly.process.title'), sub, text: mediaText, tops: steps.slice(0, 3).map((x) => ({ title: x.title, label: x.text })), cards: cards.slice(0, 3).map((c, i) => ({ ...c, label: steps[i].title, icon: icon(i) })), image: null }
    case 'halfimage':
      return { type, title: t('ly.team.title'), sub, text: mediaText, stat: k(1), tags: [{ label: steps[0].title, value: k(2).value }, { label: steps[1].title, value: k(3).value }], closing: t('ly.summary.title'), image: null }
    case 'coop':
      return { type, title: t('ly.compare.title'), sub, text: mediaText, image: null, stat: k(2), tags: [steps[0].title, steps[1].title], stats: [0, 1, 2].map((i) => ({ value: k(i).value, label: k(i).label, text: sub })) }
    case 'talent':
      return { type, title: t('ly.team.title'), sub, text: mediaText, stats: [0, 1, 2].map((i) => ({ value: k(i).value, label: k(i).label, text: sub })), image: null, points: sum.map((x, i) => ({ ...x, icon: icon(i) })) }
    default:
      return null
  }
}
