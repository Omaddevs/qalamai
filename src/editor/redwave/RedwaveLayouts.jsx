// «Qizil to‘lqin»: the pages of the scripted red-and-white corporate deck (shared/deckScripts.js →
// redwave, REDWAVE_SHAPES says what each page holds). Light grey-white pages, red waves and panels
// drawn in SVG with real colours, many photos, red icon tiles, bold red captions in capitals.
// Every page is laid out on the whole slide in %; headings shrink with their text (fitSize).
import { ImageSlot, T, get } from '../layoutKit.jsx'
import { ICONS } from '../layoutsPro.jsx'
import { at, bs, fitSize, fs } from '../scriptKit.jsx'
import { t } from '../../i18n/index.js'
import './redwave.css'

const RED = '#d0202e'
const RED2 = '#a8141f'

/** A Phosphor icon by its AI name. */
function Glyph({ name, weight = 'fill' }) {
  const G = ICONS[name] ?? ICONS.star
  return <G weight={weight} />
}

/** A picture filling its box. */
const Pic = ({ ctx, path = 'image', style, className = '' }) => (
  <div className={`rw-cell ${className}`} style={style}>
    <ImageSlot ctx={ctx} path={path} frame="round" className="rw-img" />
  </div>
)

/** The page header: a round mark and the deck's field in red capitals with a grey line under it. */
function Header({ ctx, light = false }) {
  return (
    <div className={`rw-header ${light ? 'light' : ''}`} style={at(3, 4, 46)}>
      <span className="rw-mark">
        <Glyph name="globe" weight="bold" />
      </span>
      <div>
        <T ctx={ctx} path="brand" className="rw-brand" style={fs(1.15)} />
        <span className="rw-brandline" />
      </div>
    </div>
  )
}

/** A red caption in capitals and its grey text. */
const Item = ({ ctx, path, style, align = 'left', size = 0.78 }) => (
  <div className={`rw-item ${align}`} style={style}>
    <T ctx={ctx} path={`${path}.title`} className="rw-cap" style={bs(size + 0.06)} />
    <T ctx={ctx} path={`${path}.text`} className="rw-text" style={bs(size)} />
  </div>
)

/** A heading: a red first line, an optional dark kicker line over it. */
function Heading({ ctx, style, w = 40, kicker = true, light = false }) {
  const s = ctx.slide
  return (
    <div className={`rw-heading ${light ? 'light' : ''}`} style={style}>
      {kicker && (s.kicker || ctx.editable) && <T ctx={ctx} path="kicker" className="rw-kicker" style={fs(1.25)} />}
      <T ctx={ctx} path="title" className="rw-title" style={fs(fitSize(s.title, 1.75, w, 2, { em: 0.62 }))} />
    </div>
  )
}

const num = (v) => {
  const m = String(v ?? '').replace(/\s/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : 0
}

/* ───────── cover and closing page: a photo, a red wave over its lower part, the title in white ───────── */

function Cover({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly rw rw-cover">
      <Pic ctx={ctx} style={at(0, 0, 100, 100)} className="flat" />
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M0 48 C 30 40, 55 52, 85 60 S 130 52, 160 44 L160 90 L0 90 Z" fill={RED} opacity="0.92" />
        <path d="M0 52 C 30 46, 55 58, 85 64 S 130 58, 160 50" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="0.25" />
      </svg>
      <span className="rw-sq" style={at(13, 56.5, 4.6)} />
      <span className="rw-sq" style={at(15.8, 61.5, 4.6)} />
      <T ctx={ctx} path="title" className="rw-cover-title" style={{ ...at(8.5, 74, 70), ...fs(fitSize(s.title, 4, 70, 1, { em: 0.72 })) }} />
      <T ctx={ctx} path="subtitle" className="rw-cover-sub" style={{ ...at(8.5, 85, 70), ...fs(fitSize(s.subtitle, 1.85, 70, 1, { em: 0.68 })) }} />
    </div>
  )
}

/* ───────── a red wave header, three captions on lines, a round photo, three icon discs ───────── */

function Head({ ctx }) {
  const s = ctx.slide
  const icons = s.icons ?? []
  return (
    <div className="ly rw rw-head">
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M0 0 H160 V34 C 140 40, 125 46, 110 40 C 90 30, 70 22, 45 28 C 25 33, 12 40, 0 38 Z" fill={RED} />
      </svg>
      <Header ctx={ctx} light />
      <T ctx={ctx} path="title" className="rw-title light" style={{ ...at(6, 17, 50), ...fs(fitSize(s.title, 1.9, 50, 1, { em: 0.62 })) }} />
      {(s.items ?? []).map((_, i) => (
        <div key={i} className="rw-group">
          <span className="rw-vline" style={at(14 + i * 16.5, 32 - i * 1.5, 0.15, 25 + i * 1.5)} />
          <Item ctx={ctx} path={`items.${i}`} style={at(7 + i * 16.5, 60, 15)} align="center" />
        </div>
      ))}
      <Pic ctx={ctx} className="round ring" style={at(65, 13, 23, 41)} />
      {icons.map((n, i) => (
        <span key={i} className={`rw-disc ${i === 2 ? 'red' : ''}`} style={at([73, 65, 72][i], [58, 71, 83][i], [4.4, 4.4, 6.2][i])}>
          <Glyph name={n} />
        </span>
      ))}
    </div>
  )
}

/* ───────── a red band from the top left, a photo under its curve, the heading top right ───────── */

function Section({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly rw rw-section">
      <Pic ctx={ctx} className="flat rw-clip-wave" style={at(0, 40, 100, 60)} />
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M0 0 H72 C 64 30, 40 50, 0 70 Z" fill={RED} />
        <path d="M0 74 C 40 54, 68 34, 78 0" fill="none" stroke={RED} strokeWidth="0.5" />
      </svg>
      <Header ctx={ctx} light />
      <span className="rw-tile" style={at(60, 12, 4.4)}>
        <Glyph name={s.icon} />
      </span>
      <div className="rw-col" style={at(66, 12, 30)}>
        <T ctx={ctx} path="kicker" className="rw-kicker" style={fs(1.2)} />
        <T ctx={ctx} path="title" className="rw-title dark" style={fs(fitSize(s.title, 1.6, 30, 2, { em: 0.62 }))} />
        <T ctx={ctx} path="text" className="rw-text" style={bs(0.78)} />
      </div>
    </div>
  )
}

/* ───────── a tall photo with a red half circle, a 2×2 photo grid, a caption and text ───────── */

function Gallery({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly rw rw-gallery">
      <Header ctx={ctx} />
      <span className="rw-half" style={at(-7, 30, 15, 50)} />
      <Pic ctx={ctx} path="images.0" className="flat" style={at(3, 22, 27, 70)} />
      {[1, 2, 3, 4].map((k) => (
        <Pic key={k} ctx={ctx} path={`images.${k}`} className="flat" style={at(52 + ((k - 1) % 2) * 21, 22 + Math.floor((k - 1) / 2) * 22, 20, 20)} />
      ))}
      <T ctx={ctx} path="title" className="rw-cap" style={{ ...at(52, 68, 41), ...bs(0.95) }} />
      <T ctx={ctx} path="text" className="rw-text" style={{ ...at(52, 73, 41), ...bs(0.76) }} />
    </div>
  )
}

/* ───────── a tall red panel, three photos with captions, a wavy line ───────── */

function Panel({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly rw rw-panel">
      <Header ctx={ctx} />
      <div className="rw-redpanel" style={at(4, 15, 21, 75)}>
        <span className="rw-panelicon">
          <Glyph name={s.icon} />
        </span>
        <T ctx={ctx} path="title" className="rw-cap light" style={bs(0.95)} />
        <T ctx={ctx} path="text" className="rw-text light" style={bs(0.74)} />
      </div>
      {(s.cards ?? []).map((_, i) => (
        <div key={i} className="rw-group">
          <Pic ctx={ctx} path={`cards.${i}.image`} className="flat" style={at(30 + i * 22.5, 26, 20.5, 22)} />
          <Item ctx={ctx} path={`cards.${i}`} style={at(30 + i * 22.5, 52, 20.5)} align="center" size={0.74} />
        </div>
      ))}
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M44 80 C 70 74, 90 86, 115 80 S 150 74, 160 78" fill="none" stroke={RED} strokeWidth="0.35" />
        <path d="M44 83 C 70 77, 90 89, 115 83 S 150 77, 160 81" fill="none" stroke={RED} strokeOpacity="0.5" strokeWidth="0.2" />
      </svg>
    </div>
  )
}

/* ───────── a cluster of red bubbles round a centre label, four items with icons ───────── */

const BUBBLES = [
  [0, -1.1, 0.42], [0.75, -0.75, 0.38], [1.05, 0.05, 0.4], [0.72, 0.8, 0.36], [0, 1.08, 0.38], [-0.78, 0.78, 0.4], [-1.08, 0, 0.36], [-0.72, -0.8, 0.44],
  [1.5, -1.05, 0.12], [1.6, 0.7, 0.16], [-1.5, 1.1, 0.1], [-1.55, -0.6, 0.12], [0.45, -1.55, 0.1], [-0.3, 1.6, 0.12],
]
function Bubbles({ ctx }) {
  const s = ctx.slide
  const cx = 50
  const cy = 52
  const R = 11 // cqw
  return (
    <div className="ly rw rw-bubbles">
      <Header ctx={ctx} />
      {BUBBLES.map(([x, y, d], i) => (
        <span key={i} className="rw-bubble" style={{ left: `calc(${cx}% + ${(x - d) * R}cqw)`, top: `calc(${cy}% + ${(y - d) * R * 1.0}cqw * 1)`, width: `${2 * d * R}cqw`, height: `${2 * d * R}cqw`, opacity: i < 8 ? 0.85 : 0.75 }} />
      ))}
      <span className="rw-core" style={{ left: `calc(${cx}% - ${0.72 * R}cqw)`, top: `calc(${cy}% - ${0.72 * R}cqw)`, width: `${1.44 * R}cqw`, height: `${1.44 * R}cqw` }} />
      <T ctx={ctx} path="title" className="rw-cap center" style={{ ...at(cx - 8, cy - 4, 16), ...bs(0.95) }} />
      {(s.items ?? []).map((it, i) => {
        const right = i >= 2
        const box = at(right ? 75 : 4, 28 + (i % 2) * 28, 22)
        return (
          <div key={i} className="rw-group">
            <span className="rw-icon" style={at(right ? 71.2 : 0.6, 28.5 + (i % 2) * 28, 3)}>
              <Glyph name={it.icon} />
            </span>
            <Item ctx={ctx} path={`items.${i}`} style={box} />
          </div>
        )
      })}
    </div>
  )
}

/* ───────── a diamond of red squares, four labels with leader lines, a caption under ───────── */

function Diamond({ ctx }) {
  const s = ctx.slide
  const items = s.items ?? []
  const cells = []
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.push([i, j])
  const iconCells = [[-1, -1], [1, -1], [-1, 1], [1, 1]] // the four outer corners carry the icons
  return (
    <div className="ly rw rw-diamond">
      <Header ctx={ctx} />
      {cells.map(([i, j], k) => {
        const x = 30 + (i - j) * 3.9
        const y = 38 + (i + j) * 6.9
        const at4 = iconCells.findIndex(([a, b]) => a === i && b === j)
        return (
          <span key={k} className={`rw-diam ${at4 >= 0 ? '' : 'plain'}`} style={at(x - 2.4, y - 4.3, 4.8, 8.6)}>
            {at4 >= 0 && items[at4] && <Glyph name={items[at4].icon} />}
          </span>
        )
      })}
      {items.map((_, k) => (
        <div key={k} className="rw-group">
          <span className="rw-leader" style={at(36, 19 + k * 11.5, 14, 0.2)} />
          <T ctx={ctx} path={`items.${k}.title`} className="rw-cap" style={{ ...at(51, 17.2 + k * 11.5, 30), ...bs(0.86) }} />
        </div>
      ))}
      <T ctx={ctx} path="title" className="rw-cap center" style={{ ...at(20, 73, 60), ...bs(1) }} />
      <T ctx={ctx} path="text" className="rw-text center" style={{ ...at(15, 78, 70), ...bs(0.76) }} />
    </div>
  )
}

/* ───────── seven rounded red labels on an arc, a caption and text under it ───────── */

function Arc({ ctx }) {
  const s = ctx.slide
  const labels = s.labels ?? []
  const n = Math.max(1, labels.length)
  return (
    <div className="ly rw rw-arc">
      <Header ctx={ctx} />
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M46 52 Q80 38 114 52" fill="none" stroke="#c9c9c9" strokeWidth="0.25" strokeDasharray="0.8 0.8" />
      </svg>
      {labels.map((_, i) => {
        const a = ((i - (n - 1) / 2) / ((n - 1) / 2 || 1)) * 0.95 // radians
        const x = 50 + 24 * Math.sin(a)
        const y = 58 - 34 * Math.cos(a)
        return (
          <div key={i} className="rw-chip" style={{ ...at(x - 3.6, y - 6, 7.2, 12), transform: `rotate(${(a * 180) / Math.PI}deg)` }}>
            <T ctx={ctx} path={`labels.${i}`} as="span" style={bs(0.62)} />
          </div>
        )
      })}
      <T ctx={ctx} path="title" className="rw-cap center" style={{ ...at(25, 56, 50), ...bs(1) }} />
      <T ctx={ctx} path="sub" className="rw-kicker center" style={{ ...at(25, 61, 50), ...fs(1.2) }} />
      <T ctx={ctx} path="text" className="rw-text center" style={{ ...at(15, 70, 70), ...bs(0.76) }} />
    </div>
  )
}

/* ───────── a ring with six icons, six items around it ───────── */

function Cycle({ ctx }) {
  const s = ctx.slide
  const items = s.items ?? []
  return (
    <div className="ly rw rw-cycle">
      <Header ctx={ctx} />
      <span className="rw-ring" style={{ left: 'calc(50% - 10cqw)', top: 'calc(52% - 10cqw)', width: '20cqw', height: '20cqw' }} />
      <T ctx={ctx} path="title" className="rw-cap center" style={{ ...at(42, 48, 16), ...bs(0.86) }} />
      {items.map((it, i) => {
        const a = (i / items.length) * Math.PI * 2 - Math.PI / 2 + Math.PI / items.length
        return (
          <span key={i} className={`rw-icon ring ${i % 2 ? 'red' : ''}`} style={{ left: `calc(50% + ${Math.cos(a) * 10 - 1.9}cqw)`, top: `calc(52% + ${Math.sin(a) * 10 - 1.9}cqw)`, width: '3.8cqw', height: '3.8cqw' }}>
            <Glyph name={it.icon} />
          </span>
        )
      })}
      {items.map((_, i) => {
        const right = i < 3
        const row = right ? i : 5 - i
        return <Item key={i} ctx={ctx} path={`items.${i}`} align={right ? 'left' : 'right'} style={at(right ? 66 : 8, 26 + row * 20, 26)} size={0.74} />
      })}
    </div>
  )
}

/* ───────── five numbered squares on a red zigzag, texts above and below ───────── */

function Steps({ ctx }) {
  const items = ctx.slide.items ?? []
  const xs = items.map((_, i) => 26 + i * 12)
  const ys = items.map((_, i) => (i % 2 ? 60 : 40))
  const d = xs.map((x, i) => `${i ? 'L' : 'M'}${(x * 1.6).toFixed(1)} ${(ys[i] * 0.9).toFixed(1)}`).join(' ')
  return (
    <div className="ly rw rw-steps">
      <Header ctx={ctx} />
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d={d} fill="none" stroke={RED} strokeWidth="2.4" strokeLinejoin="round" />
      </svg>
      {items.map((_, i) => (
        <div key={i} className="rw-group">
          <span className="rw-step" style={{ ...at(xs[i] - 3.6, ys[i] - 6.4, 7.2, 12.8), ...fs(1.4) }}>
            {String(i + 1).padStart(2, '0')}
          </span>
          <Item ctx={ctx} path={`items.${i}`} align="center" style={at(xs[i] - 8, i % 2 ? 72 : 15, 16)} size={0.72} />
        </div>
      ))}
    </div>
  )
}

/* ───────── a curved red panel, the heading and an area chart with two series ───────── */

function Chart({ ctx }) {
  const s = ctx.slide
  const pts = s.points ?? []
  const n = Math.max(2, pts.length)
  const max = Math.max(1, ...pts.flatMap((p) => [num(p.a), num(p.b)]))
  const line = (k) => pts.map((p, i) => `${(i / (n - 1)) * 100} ${40 - (num(p[k]) / max) * 36}`)
  const area = (k) => `M0 40 L${line(k).join(' L')} L100 40 Z`
  return (
    <div className="ly rw rw-chart">
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M0 0 H58 C 48 18, 28 22, 20 40 S 16 72, 12 90 H0 Z" fill={RED} />
      </svg>
      <Header ctx={ctx} light />
      <Heading ctx={ctx} style={at(38, 13, 56)} w={56} />
      <T ctx={ctx} path="text" className="rw-text" style={{ ...at(38, 24, 56), ...bs(0.74) }} />
      <div className="rw-plot" style={at(30, 38, 64, 36)}>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="rw-plotsvg">
          {[8, 16, 24, 32].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="#e2e2e2" strokeWidth="0.2" />)}
          <path d={area('a')} fill="#df5a63" />
          <path d={area('b')} fill="#7a1f26" />
        </svg>
      </div>
      <div className="rw-xlabels" style={at(30, 75, 64)}>
        {pts.map((_, i) => <T key={i} ctx={ctx} path={`points.${i}.label`} as="span" style={bs(0.6)} />)}
      </div>
      {(s.series ?? []).map((_, i) => (
        <div key={i} className="rw-group">
          <span className={`rw-tile ${i ? 'dark' : ''}`} style={at(30 + i * 34, 82, 3.6)}>
            <Glyph name={i ? 'growth' : 'star'} />
          </span>
          <div className="rw-item" style={at(35 + i * 34, 81.5, 26)}>
            <T ctx={ctx} path={`series.${i}.name`} className="rw-cap" style={bs(0.74)} />
            <T ctx={ctx} path={`series.${i}.text`} className="rw-text" style={bs(0.68)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── text left, a mosaic of red icon tiles and photos ───────── */

function Mosaic({ ctx }) {
  const s = ctx.slide
  const order = [['t', 0], ['i', 0], ['t', 1], ['i', 1], ['t', 2], ['i', 2]]
  return (
    <div className="ly rw rw-mosaic">
      <Header ctx={ctx} />
      <Heading ctx={ctx} style={at(4, 30, 28)} w={28} />
      <T ctx={ctx} path="text" className="rw-text" style={{ ...at(4, 44, 28), ...bs(0.74) }} />
      {order.map(([k, i], n) => {
        const box = at(36 + (n % 3) * 15.6, 24 + Math.floor(n / 3) * 29, 15, 27.5)
        return k === 'i' ? (
          <Pic key={n} ctx={ctx} path={`images.${i}`} className="flat" style={box} />
        ) : (
          <div key={n} className="rw-mtile" style={box}>
            <span className="rw-micon">
              <Glyph name={s.tiles?.[i]?.icon} weight="regular" />
            </span>
            <T ctx={ctx} path={`tiles.${i}.title`} className="rw-cap light center" style={bs(0.7)} />
          </div>
        )
      })}
    </div>
  )
}

/* ───────── a wide photo left, a red panel with a curved edge right, three tabs ───────── */

function Bridge({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly rw rw-bridge">
      <Header ctx={ctx} />
      <Pic ctx={ctx} className="flat" style={at(0, 18, 62, 64)} />
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M88 16.2 H160 V73.8 H74 C 84 60, 92 44, 88 16.2 Z" fill={RED} opacity="0.96" />
      </svg>
      <Heading ctx={ctx} style={at(60, 21, 36)} w={36} light />
      <T ctx={ctx} path="text" className="rw-text light" style={{ ...at(60, 34, 36), ...bs(0.74) }} />
      {(s.tabs ?? []).map((_, i) => (
        <div key={i} className="rw-tab" style={at(62 + i * 9, 66 - i * 2.5, 7.4, 16 + i * 2.5)}>
          <T ctx={ctx} path={`tabs.${i}`} as="span" style={bs(0.62)} />
        </div>
      ))}
    </div>
  )
}

/* ───────── a desktop and a laptop with the photo on their screens, a red panel with a figure ───────── */

function Device({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly rw rw-device">
      <Header ctx={ctx} />
      <span className="rw-redside" style={at(50, 0, 50, 100)} />
      <span className="rw-redline" style={at(52, 13, 46, 0.25)} />
      <div className="rw-screen big" style={at(11, 24, 39, 44)}>
        <Pic ctx={ctx} className="flat" style={at(3, 5, 94, 90)} />
      </div>
      <span className="rw-stand" style={at(28, 68, 5, 8)} />
      <span className="rw-standbase" style={at(24, 76, 13, 1.4)} />
      <div className="rw-screen" style={at(5, 51, 30, 33)}>
        <Pic ctx={ctx} className="flat" style={at(3, 5, 94, 90)} />
      </div>
      <span className="rw-laptopbase" style={at(3, 84, 34, 1.8)} />
      <T ctx={ctx} path="value" className="rw-big" style={{ ...at(56, 21, 38), ...fs(fitSize(s.value, 5.2, 38, 1, { em: 0.7 })) }} />
      <div className="rw-heading light" style={at(56, 36, 38)}>
        <T ctx={ctx} path="kicker" className="rw-kicker" style={fs(1.15)} />
        <T ctx={ctx} path="title" className="rw-title" style={fs(fitSize(s.title, 1.45, 38, 2, { em: 0.62 }))} />
      </div>
      {(s.points ?? []).map((_, i) => (
        <div key={i} className="rw-point" style={at(56, 50 + i * 8.5, 38)}>
          <span className="rw-pdot" />
          <T ctx={ctx} path={`points.${i}`} as="span" style={bs(0.7)} />
        </div>
      ))}
      {(s.icons ?? []).map((n, i) => (
        <span key={i} className="rw-white" style={at(58 + i * 12.5, 79, 6.6)}>
          <Glyph name={n} weight="regular" />
        </span>
      ))}
    </div>
  )
}

/* ───────── two photos and the text left, paired bars right, a red wave at the bottom ───────── */

function Bars({ ctx }) {
  const s = ctx.slide
  const bars = s.bars ?? []
  const max = Math.max(1, ...bars.flatMap((b) => [num(b.a), num(b.b)]))
  return (
    <div className="ly rw rw-bars">
      <svg className="rw-svg" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M0 64 C 20 72, 50 80, 90 76 S 140 66, 160 70 V90 H0 Z" fill={RED} />
      </svg>
      <Header ctx={ctx} />
      <Heading ctx={ctx} style={at(4, 14, 40)} w={40} />
      <Pic ctx={ctx} path="images.0" className="flat" style={at(4, 31, 19, 17)} />
      <Pic ctx={ctx} path="images.1" className="flat" style={at(24, 31, 19, 17)} />
      <T ctx={ctx} path="text" className="rw-text" style={{ ...at(4, 51, 40), ...bs(0.72) }} />
      {bars.map((b, i) => {
        const x = 56 + i * 8
        const ha = (num(b.a) / max) * 40
        const hb = (num(b.b) / max) * 40
        return (
          <div key={i} className="rw-group">
            <span className="rw-bar red" style={at(x, 58 - ha, 1.6, ha)} />
            <span className="rw-bar dark" style={at(x + 2.6, 58 - hb, 1.6, hb)} />
            <T ctx={ctx} path={`bars.${i}.label`} className="rw-text center" style={{ ...at(x - 2, 59.5, 8.2), ...bs(0.58) }} />
          </div>
        )
      })}
      <div className="rw-legend" style={at(56, 9, 40)}>
        {(s.series ?? []).map((_, i) => (
          <span key={i}>
            <i className={i ? 'dark' : 'red'} />
            <T ctx={ctx} path={`series.${i}`} as="span" style={bs(0.62)} />
          </span>
        ))}
      </div>
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const RW_RENDER = {
  rwhead: Head, rwsection: Section, rwgallery: Gallery, rwpanel: Panel, rwbubbles: Bubbles, rwdiamond: Diamond, rwarc: Arc,
  rwcycle: Cycle, rwsteps: Steps, rwchart: Chart, rwmosaic: Mosaic, rwbridge: Bridge, rwdevice: Device, rwbars: Bars,
}

/** The design's own cover and closing page (theme.own in templates.js). */
export const RW_OWN = { title: Cover, end: Cover }

/* ───────── sample pages, built from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}
const ICON_ROW = ['idea', 'target', 'growth', 'users', 'shield', 'rocket', 'globe', 'star']

/** A filled page of one of the redwave types (also its cover and closing page), in the interface language. */
export function rwSample(type) {
  const cards = pairs('ly.cards.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const [mediaTitle, mediaText] = parts('ly.media.0')
  const kicker = parts('ly.kicker')[0]
  const chart = pairs('ly.chart.items', 'label', 'value')
  const icon = (i) => ICON_ROW[i % ICON_ROW.length]
  const text = (i) => [mediaText, parts('ly.media.1')[1], t('ly.summary.text')][i % 3]
  switch (type) {
    case 'title':
      return { type, kicker, title: t('tpl.sample.redwave').split('|')[0], subtitle: t('tpl.sample.redwave').split('|')[1], image: null }
    case 'end': {
      const [title, subtitle] = parts('ly.end')
      return { type, title, subtitle, image: null }
    }
    case 'rwhead':
      return { type, title: mediaTitle, items: sum.map((x) => ({ title: x.title, text: x.text })), image: null, icons: ['mobile', 'chip', 'design'] }
    case 'rwsection':
      return { type, kicker, title: t('ly.summary.title'), text: `${mediaText} ${t('ly.summary.text')}`, icon: 'building', image: null }
    case 'rwgallery':
      return { type, title: t('ly.gallery.title'), text: `${mediaText} ${parts('ly.media.1')[1]}`, images: [null, null, null, null, null] }
    case 'rwpanel':
      return { type, title: t('ly.features.title'), text: mediaText, icon: 'puzzle', cards: cards.slice(0, 3).map((c) => ({ ...c, image: null })) }
    case 'rwbubbles':
      return { type, title: kicker, items: cards.map((c, i) => ({ title: c.title, text: text(i), icon: icon(i) })) }
    case 'rwdiamond':
      return { type, title: t('ly.cards.title'), text: mediaText, items: steps.map((x, i) => ({ title: x.title, icon: icon(i) })) }
    case 'rwarc':
      return { type, labels: [...steps.map((x) => x.title), ...cards.map((c) => c.title)].slice(0, 7), title: kicker, sub: t('ly.summary.title'), text: `${mediaText} ${t('ly.summary.text')}` }
    case 'rwcycle':
      return { type, title: t('ly.process.title'), items: [...steps, ...cards].slice(0, 6).map((x, i) => ({ title: x.title, text: text(i), icon: icon(i) })) }
    case 'rwsteps':
      return { type, items: [...steps, cards[0]].map((x) => ({ title: x.title, text: mediaText })) }
    case 'rwchart':
      return {
        type, kicker, title: t('ly.chart.title'), text: mediaText,
        series: [{ name: cards[0].title, text: cards[0].text }, { name: cards[1].title, text: cards[1].text }],
        points: [...chart, ...chart].slice(0, 8).map((c, i) => ({ label: String(2018 + i), a: String(num(c.value) + (i % 3) * 7), b: String(Math.round(num(c.value) * 0.55)) })),
      }
    case 'rwmosaic':
      return { type, kicker, title: t('ly.features.title'), text: mediaText, tiles: cards.slice(0, 3).map((c, i) => ({ title: c.title, icon: icon(i) })), images: [null, null, null] }
    case 'rwbridge':
      return { type, kicker, title: mediaTitle, text: `${mediaText} ${parts('ly.media.1')[1]}`, tabs: steps.slice(0, 3).map((x) => x.title), image: null }
    case 'rwdevice':
      return { type, value: '95%', kicker, title: t('ly.summary.title'), points: sum.map((x) => x.text), icons: ['search', 'growth', 'design'], image: null }
    case 'rwbars':
      return {
        type, kicker, title: t('ly.chart.title'), text: mediaText, images: [null, null], series: [cards[0].title, cards[1].title],
        bars: chart.slice(0, 5).map((c, i) => ({ label: c.label || String(2020 + i), a: c.value, b: String(Math.round(num(c.value) * 0.7)) })),
      }
    default:
      return null
  }
}
