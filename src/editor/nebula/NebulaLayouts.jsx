// «Nebula»: the pages of the scripted violet-to-magenta deck (shared/deckScripts.js → nebula,
// NEBULA_SHAPES says what each page holds). Deep violet ground warming to magenta, glossy light
// ribbons (the decor), white figures, a bold first title line over a light second one, charts
// drawn in SVG with real colours. Every page is laid out on the whole slide in %.
import { ArrowDown, Circle } from '@phosphor-icons/react'
import { t } from '../../i18n/index.js'
import { ImageSlot, T, get } from '../layoutKit.jsx'
import { ICONS } from '../layoutsPro.jsx'
import { at, bs, fitSize, fs } from '../scriptKit.jsx'
import './nebula.css'

/** A number from a value like "43K", "1 250", "$58B", "35%" (0 when there is none). */
const numOf = (v) => {
  const m = String(v ?? '').replace(/\s/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/)
  if (!m) return 0
  const n = Number(m[0])
  const unit = String(v).slice(String(v).indexOf(m[0]) + m[0].length).trim().toLowerCase()
  const mult = /^(k|ming|тыс)/.test(unit) ? 1e3 : /^(m|mln|млн)/.test(unit) ? 1e6 : /^(b|mlrd|млрд)/.test(unit) ? 1e9 : 1
  return n * mult
}

/** The bold first line and light second line of a heading. */
function Heading({ ctx, style, base = 3.5, w = 30, one = false }) {
  const s = ctx.slide
  // Inter's bold capitals run wider than the default estimate: each line is sized to stay on one line
  const size = Math.min(fitSize(s.title, base, w, 1, { em: 0.74, min: base * 0.35 }), fitSize(s.title2, base, w, 1, { em: 0.7, min: base * 0.35 }))
  return (
    <div className={`nb-heading ${one ? 'one' : ''}`} style={{ ...style, ...fs(size) }}>
      <T ctx={ctx} path="title" className="nb-bold" />
      <T ctx={ctx} path="title2" className="nb-light" />
    </div>
  )
}

/** The deck's field with its mark, bottom left (as the design's logo). */
const Brand = ({ ctx }) =>
  ctx.slide.brand || ctx.editable ? (
    <div className="nb-brand" style={{ ...at(5, 91.5, 30), ...bs(0.9) }}>
      <span className="nb-logo" />
      <T ctx={ctx} path="brand" as="span" />
    </div>
  ) : null

const PageNo = ({ ctx }) => (ctx.index != null ? <span className="nb-pageno" style={bs(0.7)}>{String(ctx.index + 1).padStart(2, '0')}</span> : null)

/** A glossy ball on a line. */
const Ball = ({ x, y, d = 1.7 }) => <span className="nb-ball" style={{ left: `${x}%`, top: `${y}%`, width: `${d}cqw`, height: `${d}cqw` }} />

/* ───────── cover and closing page ───────── */

function Cover({ ctx, end = false }) {
  const s = ctx.slide
  return (
    <div className={`ly nb nb-cover ${end ? 'end' : ''}`}>
      {!end && <T ctx={ctx} path="kicker" className="nb-kicker" style={{ ...at(5.5, 8, 40), ...bs(0.95) }} />}
      <div className="nb-cell nb-frame" style={end ? at(5, 12, 40, 76) : at(55, 12, 40, 76)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="nb-img" />
      </div>
      {/* heading, rule and text flow in one column, so a longer heading pushes the rest down */}
      <div className="nb-covercol" style={end ? at(51, 26, 44) : at(5.5, 26, 46)}>
        <div className="nb-coverhead" style={fs(Math.min(fitSize(s.title, 5.6, 44, 2), fitSize(s.title2, 5.6, 44, 2)))}>
          <T ctx={ctx} path="title" className="nb-bold" />
          <T ctx={ctx} path="title2" className="nb-light" />
        </div>
        <span className="nb-rule" />
        <T ctx={ctx} path="text" className="nb-text" style={bs(1.05)} />
      </div>
    </div>
  )
}

/* ───────── target market: an area curve with three figures on vertical lines ───────── */

function Market({ ctx }) {
  const points = ctx.slide.points ?? []
  const spots = [[44, 72], [61, 57], [79, 21]]
  return (
    <div className="ly nb nb-market">
      <svg className="nb-svg" viewBox="0 0 100 100" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <defs>
          <linearGradient id="nbArea" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3a1c8f" />
            <stop offset="0.6" stopColor="#5b2bd6" />
            <stop offset="1" stopColor="#c0277c" />
          </linearGradient>
          <pattern id="nbHatch" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
            <line x1="0" y1="0" x2="0" y2="2.4" stroke="rgba(255,255,255,0.12)" strokeWidth="0.25" />
          </pattern>
        </defs>
        <path d="M28 100 C 38 100, 38 72, 44 72 S 55 60, 61 57 S 74 30, 79 21 S 92 6, 100 3 L100 100 Z" fill="url(#nbArea)" />
        <path d="M28 100 C 38 100, 38 72, 44 72 S 55 60, 61 57 S 74 30, 79 21 S 92 6, 100 3 L100 100 Z" fill="url(#nbHatch)" />
        <path d="M28 100 C 38 100, 38 72, 44 72 S 55 60, 61 57 S 74 30, 79 21 S 92 6, 100 3" fill="none" stroke="#ff4fa0" strokeWidth="0.35" />
      </svg>
      {spots.map(([x], i) => <span key={i} className="nb-line v" style={at(x, 0, 0.18, 100)} />)}
      {spots.map(([x, y], i) => <Ball key={i} x={x - 0.85} y={y - 1.5} />)}
      {points.map((_, i) => {
        const [x, y] = spots[i]
        return (
          <div key={i} className="nb-point" style={i === 2 ? at(x + 1.4, 8, 15) : at(x + 1.4, y - 15, 15.5)}>
            <T ctx={ctx} path={`points.${i}.value`} className="nb-figure" style={fs(3.4)} />
            <T ctx={ctx} path={`points.${i}.label`} className="nb-small" style={bs(0.82)} />
          </div>
        )
      })}
      <Heading ctx={ctx} style={at(5.5, 8, 26)} />
      <T ctx={ctx} path="text" className="nb-text" style={{ ...at(5.5, 26, 22), ...bs(0.82) }} />
      <T ctx={ctx} path="note" className="nb-tiny" style={{ ...at(5.5, 85, 22), ...bs(0.66) }} />
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── how it works: a capsule with four numbers, arrows down to four steps ───────── */

function Steps({ ctx }) {
  const steps = ctx.slide.steps ?? []
  const xs = [28, 40.5, 53, 66]
  return (
    <div className="ly nb nb-steps">
      <Heading ctx={ctx} style={at(5.5, 8, 14)} w={14} />
      <PageNo ctx={ctx} />
      <span className="nb-track" style={at(21, 10, 66, 29)} />
      <span className="nb-pill p3" style={at(22.2, 12.2, 51, 24.6)} />
      <span className="nb-pill p2" style={at(22.2, 12.2, 38, 24.6)} />
      <span className="nb-pill p1" style={at(22.2, 12.2, 25.5, 24.6)} />
      {steps.map((_, i) => (
        <div key={i} className="nb-group">
          <span className="nb-stepno" style={{ ...at(xs[i] - 3, 22.3, 6), ...bs(0.78) }}>{String(i + 1).padStart(2, '0')}</span>
          <span className="nb-line v" style={at(xs[i], 29, 0.12, 12)} />
          <ArrowDown className="nb-arrow" style={at(xs[i] - 0.7, 39.6, 1.4)} weight="bold" />
          <T ctx={ctx} path={`steps.${i}.title`} className="nb-steptitle" style={{ ...at(xs[i] - 6, 46, 12), ...bs(0.88) }} />
          <T ctx={ctx} path={`steps.${i}.text`} className="nb-tiny center" style={{ ...at(xs[i] - 6, 52.5, 12), ...bs(0.68) }} />
        </div>
      ))}
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── market size: bullets, four nested squares from the widest group to the smallest ───────── */

function Size({ ctx }) {
  const s = ctx.slide
  const boxes = [at(52, 15, 40, 73), at(52, 33, 29, 55), at(52, 49, 19, 39), at(52, 74, 10, 14)]
  return (
    <div className="ly nb nb-size">
      <Heading ctx={ctx} style={at(5.5, 8, 26)} />
      <PageNo ctx={ctx} />
      <ul className="nb-bullets" style={{ ...at(5.5, 29, 42), ...bs(0.78) }}>
        {(s.bullets ?? []).map((_, i) => (
          <li key={i}>
            <Circle weight="fill" />
            <span>
              <T ctx={ctx} path={`bullets.${i}.bold`} as="span" className="nb-b" /> <T ctx={ctx} path={`bullets.${i}.text`} as="span" className="nb-g" />
            </span>
          </li>
        ))}
      </ul>
      {(s.levels ?? []).map((_, i) => (
        <div key={i} className={`nb-box b${i}`} style={boxes[i]}>
          <T ctx={ctx} path={`levels.${i}.label`} className="nb-boxlabel" style={bs(0.62)} />
          <T ctx={ctx} path={`levels.${i}.value`} className="nb-boxvalue" style={fs(i === 3 ? 1.3 : 2.1)} />
        </div>
      ))}
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── four big figures on lines, a glowing arc with a statement ───────── */

function Numbers({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly nb nb-numbers">
      <svg className="nb-svg" viewBox="0 0 100 100" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <defs>
          <linearGradient id="nbArc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c46ef0" />
            <stop offset="0.5" stopColor="#8a3fd8" />
            <stop offset="1" stopColor="#5a1f9e" />
          </linearGradient>
        </defs>
        <path d="M2 100 L2 74 Q50 34 98 74 L98 100 Z" fill="url(#nbArc)" />
      </svg>
      {(s.stats ?? []).map((_, i) => (
        <div key={i} className="nb-group">
          <span className="nb-line v" style={at(7 + i * 22.4, 5, 0.18, 52)} />
          <span className="nb-tick" style={at(6.6 + i * 22.4, 5, 0.9)} />
          <T ctx={ctx} path={`stats.${i}.value`} className="nb-figure" style={{ ...at(8.4 + i * 22.4, 8, 19), ...fs(3.4) }} />
          <T ctx={ctx} path={`stats.${i}.text`} className="nb-tiny" style={{ ...at(8.4 + i * 22.4, 18.5, 17), ...bs(0.66) }} />
        </div>
      ))}
      <div className="nb-statement" style={{ ...at(14, 62, 72), ...fs(fitSize(`${s.statement ?? ''} ${s.statement2 ?? ''}`, 2.6, 72, 4)) }}>
        <T ctx={ctx} path="statement" className="nb-bold" />
        <T ctx={ctx} path="statement2" className="nb-light" />
      </div>
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── business model: three tiers on a band, a note under it ───────── */

function Tiers({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly nb nb-tiers">
      <T ctx={ctx} path="title" className="nb-bold" style={{ ...at(7, 12, 40), ...fs(fitSize(s.title, 2.4, 40, 1)) }} />
      <T ctx={ctx} path="text" className="nb-text" style={{ ...at(58, 8, 36), ...bs(0.86) }} />
      {(s.tiers ?? []).map((_, i) => (
        <div key={i} className={`nb-tier t${i}`} style={at(i * 34.6, 25, 33.8, 43)}>
          <T ctx={ctx} path={`tiers.${i}.value`} className="nb-figure" style={fs(3.4)} />
          <T ctx={ctx} path={`tiers.${i}.name`} className="nb-small" style={bs(0.8)} />
          <T ctx={ctx} path={`tiers.${i}.text`} className="nb-tiny nb-tiertext" style={bs(0.7)} />
        </div>
      ))}
      <span className="nb-band" style={at(0, 68, 100, 16)} />
      <div className="nb-foot" style={at(58, 72, 36)}>
        <T ctx={ctx} path="foot.title" className="nb-b" style={bs(0.82)} />
        <T ctx={ctx} path="foot.text" className="nb-tiny" style={bs(0.68)} />
      </div>
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── competitors on two axes: text left, a light panel with the matrix ───────── */

function Matrix({ ctx }) {
  const s = ctx.slide
  const pos = (it) => ({ x: 36 + ((Number(it.x) || 50) / 100) * 50, y: 86 - ((Number(it.y) || 50) / 100) * 72 })
  return (
    <div className="ly nb nb-matrix">
      <span className="nb-panel" style={at(33, 0, 67, 100)} />
      <Heading ctx={ctx} style={at(5.5, 8, 25)} />
      <T ctx={ctx} path="text" className="nb-text" style={{ ...at(5.5, 56, 22), ...bs(0.74) }} />
      <span className="nb-axis v" style={at(66, 10, 0.12, 78)} />
      <span className="nb-axis h" style={at(36, 46, 58, 0.2)} />
      <T ctx={ctx} path="axes.top" className="nb-axislabel center" style={{ ...at(56, 6, 20), ...bs(0.6) }} />
      <T ctx={ctx} path="axes.bottom" className="nb-axislabel center" style={{ ...at(56, 89.5, 20), ...bs(0.6) }} />
      <T ctx={ctx} path="axes.left" className="nb-axislabel" style={{ ...at(36, 42.5, 14), ...bs(0.6) }} />
      <T ctx={ctx} path="axes.right" className="nb-axislabel right" style={{ ...at(80, 48.5, 14), ...bs(0.6) }} />
      {(s.items ?? []).map((it, i) => {
        const { x, y } = pos(it)
        const G = ICONS[it.icon] ?? ICONS.star
        return (
          <div key={i} className="nb-company" style={{ ...at(Math.min(x, 82), y, 16), ...fs(1.35) }}>
            <span className={`nb-badge c${i}`}>
              <G weight="fill" />
            </span>
            <T ctx={ctx} path={`items.${i}.name`} as="span" />
          </div>
        )
      })}
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── revenue forecast: a multiple, four rising bars ───────── */

function Forecast({ ctx }) {
  const s = ctx.slide
  const bars = s.bars ?? []
  const max = Math.max(1, ...bars.map((b) => numOf(b.value)))
  return (
    <div className="ly nb nb-forecast">
      <Heading ctx={ctx} style={at(8, 10, 24)} />
      <div className="nb-multiple" style={at(8, 32, 22)}>
        <T ctx={ctx} path="stat.value" as="span" className="nb-figure" style={fs(3)} />
        <T ctx={ctx} path="stat.label" as="span" className="nb-small" style={bs(0.74)} />
      </div>
      <T ctx={ctx} path="text" className="nb-tiny" style={{ ...at(6, 58, 22), ...bs(0.62) }} />
      {bars.map((b, i) => {
        const h = Math.max(8, (numOf(b.value) / max) * 58)
        const l = 40 + i * 14
        return (
          <div key={i} className="nb-group">
            <T ctx={ctx} path={`bars.${i}.value`} className="nb-figure" style={{ ...at(l, 84 - h - 10, 14), ...fs(3.1) }} />
            <span className={`nb-bar b${i}`} style={at(l, 84 - h, 14, h)} />
            <T ctx={ctx} path={`bars.${i}.label`} className="nb-tiny center" style={{ ...at(l, 86, 14), ...bs(0.58) }} />
          </div>
        )
      })}
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── three pillars on a rising curve ───────── */

function Pillars({ ctx }) {
  const s = ctx.slide
  const spots = [[16, 58], [48, 50], [87, 18]]
  const texts = [at(9, 64, 22), at(41, 56, 22), at(74, 26, 22)]
  return (
    <div className="ly nb nb-pillars">
      <svg className="nb-svg" viewBox="0 0 100 100" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <path d="M0 62 C 8 58, 12 58, 16 58 S 36 56, 48 50 S 74 30, 87 18 S 96 12, 100 10" fill="none" stroke="url(#nbCurve)" strokeWidth="0.45" />
        <defs>
          <linearGradient id="nbCurve" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(255,255,255,0.15)" />
            <stop offset="0.5" stopColor="#ff5a9e" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
        </defs>
      </svg>
      {spots.map(([x, y], i) => <Ball key={i} x={x - 0.85} y={y - 1.5} d={i === 1 ? 2.2 : 1.7} />)}
      <div className="nb-heading wide" style={{ ...at(8.5, 16, 46), ...fs(fitSize(`${s.title ?? ''} ${s.title2 ?? ''}`, 3, 46, 3)) }}>
        <T ctx={ctx} path="title" as="span" className="nb-bold" /> <T ctx={ctx} path="title2" as="span" className="nb-light" />
      </div>
      {(s.items ?? []).map((_, i) => (
        <div key={i} className="nb-group">
          <span className="nb-bignum" style={{ ...at(texts[i].left ? parseFloat(texts[i].left) + 14 : 0, parseFloat(texts[i].top) - 5, 6), ...fs(4.6) }}>{i + 1}</span>
          <div className="nb-pillar" style={texts[i]}>
            <T ctx={ctx} path={`items.${i}.title`} className="nb-b" style={bs(0.9)} />
            <T ctx={ctx} path={`items.${i}.text`} className="nb-tiny" style={bs(0.64)} />
          </div>
        </div>
      ))}
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── roadmap: four periods on a line, the current one on a light panel ───────── */

function Roadmap({ ctx }) {
  const s = ctx.slide
  const here = Math.min(3, Math.max(0, (parseInt(s.here, 10) || 3) - 1))
  const x = (i) => 3 + i * 23.6
  return (
    <div className="ly nb nb-roadmap">
      <div className="nb-herepanel" style={at(x(here) + 2, 0, 21.6, 100)} />
      <T ctx={ctx} path="kicker" className="nb-tiny dark" style={{ ...at(x(here) + 3.2, 7, 18), ...bs(0.6) }} />
      <T ctx={ctx} path="title" className="nb-bold dark" style={{ ...at(x(here) + 3.2, 12, 19), ...fs(fitSize(s.title, 2.3, 19, 1)) }} />
      <PageNo ctx={ctx} />
      <span className="nb-glowline" style={at(0, 39, 100, 0.5)} />
      {(s.items ?? []).map((_, i) => (
        <div key={i} className={`nb-group ${i === here ? 'here' : ''}`}>
          <Ball x={x(i) + 3.4} y={37.7} />
          <T ctx={ctx} path={`items.${i}.code`} className="nb-figure" style={{ ...at(x(i) + 3.2, 44, 19), ...fs(3.6) }} />
          <T ctx={ctx} path={`items.${i}.title`} className="nb-b" style={{ ...at(x(i) + 3.2, 58, 18), ...bs(0.82) }} />
          <T ctx={ctx} path={`items.${i}.text`} className="nb-tiny" style={{ ...at(x(i) + 3.2, 67, 18), ...bs(0.6) }} />
        </div>
      ))}
      <Brand ctx={ctx} />
    </div>
  )
}

/* ───────── rings: four nested circles left, the message right ───────── */

function Rings({ ctx }) {
  const s = ctx.slide
  const sizes = [37, 28.5, 20, 11.5] // % of the page width
  return (
    <div className="ly nb nb-rings">
      <span className="nb-panel" style={at(0, 0, 51, 100)} />
      {(s.levels ?? []).map((_, i) => {
        const w = sizes[i]
        const h = (w * 16) / 9
        const top = 50 - h / 2
        return (
          <div key={i} className="nb-group">
            <span className={`nb-ring r${i}`} style={at(25 - w / 2, top, w, h)} />
            <div className={`nb-ringlabel ${i ? 'light' : ''}`} style={{ ...at(25 - 8, i === 3 ? 46 : top + 3.2, 16), ...bs(0.55) }}>
              <T ctx={ctx} path={`levels.${i}.label`} />
              <T ctx={ctx} path={`levels.${i}.value`} />
            </div>
          </div>
        )
      })}
      <T ctx={ctx} path="kicker" className="nb-b" style={{ ...at(57, 30, 36), ...bs(0.68) }} />
      <T ctx={ctx} path="text" className="nb-message" style={{ ...at(57, 36, 37), ...fs(fitSize(s.text, 1.45, 37, 7)) }} />
      <Brand ctx={ctx} />
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const NB_RENDER = {
  nbmarket: Market, nbsteps: Steps, nbsize: Size, nbnumbers: Numbers, nbtiers: Tiers, nbmatrix: Matrix,
  nbforecast: Forecast, nbpillars: Pillars, nbroadmap: Roadmap, nbrings: Rings,
}

/** The design's own cover and closing page (theme.own in templates.js). */
export const NB_OWN = { title: Cover, end: (p) => <Cover {...p} end /> }

/* ───────── sample pages, built from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}
const two = (s) => {
  const [a, ...b] = String(s).split(' ')
  return { title: a, title2: b.join(' ') || '' }
}

/** A filled page of one of the nebula types (also its cover and closing page), in the interface language. */
export function nbSample(type) {
  const cards = pairs('ly.cards.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const kpi = parts('ly.kpi.items')
  const k = (i) => ({ label: kpi[i * 3], value: kpi[i * 3 + 1] })
  const [, mediaText] = parts('ly.media.0')
  const chart = pairs('ly.chart.items', 'label', 'value')
  switch (type) {
    case 'title':
      return { type, kicker: parts('ly.kicker')[0], ...two(t('ly.summary.title')), text: t('ly.summary.text'), image: null }
    case 'end': {
      const [title, title2] = parts('ly.end')
      return { type, title, title2, text: t('ly.stats.text'), image: null }
    }
    case 'nbmarket':
      return { type, ...two(t('ly.chart.title')), text: mediaText, points: [0, 1, 2].map((i) => k(i)), note: t('ly.chart.text') }
    case 'nbsteps':
      return { type, ...two(t('ly.process.title')), steps: steps.map((x) => ({ title: x.title, text: mediaText })) }
    case 'nbsize':
      return { type, ...two(t('ly.stats.title')), bullets: cards.map((c) => ({ bold: c.title, text: c.text })), levels: [3, 2, 1, 0].map((i) => k(i)) }
    case 'nbnumbers': {
      const [s1, s2] = t('ly.summary.text').split(/(?<=\S)\s(?=\S)/).reduce((acc, w, i, all) => (i < all.length / 2 ? [`${acc[0]} ${w}`.trim(), acc[1]] : [acc[0], `${acc[1]} ${w}`.trim()]), ['', ''])
      return { type, stats: [0, 1, 2, 3].map((i) => ({ value: k(i).value, text: mediaText })), statement: s1, statement2: s2 }
    }
    case 'nbtiers':
      return { type, title: t('ly.pricing.title'), text: mediaText, tiers: [3, 1, 4].map((i, j) => ({ value: k(i).value, name: cards[j].title, text: cards[j].text })), foot: { title: sum[0].title, text: sum[0].text } }
    case 'nbmatrix':
      return {
        type, ...two(t('ly.matrix.title')), text: t('ly.matrix.text'),
        axes: { top: steps[0].title, bottom: steps[1].title, left: steps[2].title, right: steps[3].title },
        items: cards.map((c, i) => ({ name: c.title, icon: ['star', 'globe', 'rocket', 'target'][i], x: [80, 30, 70, 25][i], y: [85, 65, 40, 30][i] })),
      }
    case 'nbforecast':
      return { type, ...two(t('ly.chart.title')), stat: { value: '4X', label: t('ly.stats.title') }, text: t('ly.chart.text'), bars: chart.slice(0, 4) }
    case 'nbpillars': {
      const words = t('ly.summary.text').split(' ')
      return { type, title: words.slice(0, 3).join(' '), title2: words.slice(3).join(' '), items: sum.slice(0, 3) }
    }
    case 'nbroadmap':
      return { type, kicker: t('ly.roadmap.title'), title: steps[2].title, here: '3', items: parts('ly.roadmap.phases').reduce((acc, x, i, all) => (i % 2 ? acc : [...acc, { code: all[i + 1], title: x, text: mediaText }]), []) }
    case 'nbrings':
      return { type, levels: cards.map((c, i) => ({ label: c.title, value: ['40%', '30%', '20%', '10%'][i] })), kicker: t('ly.summary.title'), text: t('ly.summary.text') }
    default:
      return null
  }
}
