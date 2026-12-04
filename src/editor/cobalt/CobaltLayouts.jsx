// «Kobalt»: the pages of the scripted blue consulting deck (shared/deckScripts.js → cobalt,
// COBALT_SHAPES says what each page holds). White pages with navy blocks, pale blue cards with one
// card in the blue gradient, black-and-white photos with rounded corners, a small blue kicker over a
// two-line heading. Every page is laid out on the whole slide in %; headings shrink with their text.
import { ArrowRight, Diamond } from '@phosphor-icons/react'
import { t } from '../../i18n/index.js'
import { ImageSlot, T, get } from '../layoutKit.jsx'
import { ICONS } from '../layoutsPro.jsx'
import { at, bs, fitSize, fs } from '../scriptKit.jsx'
import './cobalt.css'

function Glyph({ name, weight = 'regular' }) {
  const G = ICONS[name] ?? ICONS.star
  return <G weight={weight} />
}

const Pic = ({ ctx, path = 'image', style, className = '' }) => (
  <div className={`cb-cell ${className}`} style={style}>
    <ImageSlot ctx={ctx} path={path} frame="round" className="cb-img" />
  </div>
)

/** The small blue kicker over a two-line heading. */
function Heading({ ctx, style, w = 34, light = false, base = 2.5 }) {
  const s = ctx.slide
  return (
    <div className={`cb-heading ${light ? 'light' : ''}`} style={style}>
      <T ctx={ctx} path="kicker" className="cb-kicker" style={bs(0.62)} />
      <T ctx={ctx} path="title" className="cb-title" style={fs(fitSize(s.title, base, w, 2, { em: 0.56 }))} />
    </div>
  )
}

const Arrow = ({ style, light = false }) => (
  <span className={`cb-arrow ${light ? 'light' : ''}`} style={style}>
    <ArrowRight weight="bold" />
  </span>
)

/** A card: icon, title, text; `blue` paints it in the gradient. */
function Card({ ctx, path, style, blue = false, arrow = false, row = false, icon = true }) {
  const c = get(ctx.slide, path) ?? {}
  return (
    <div className={`cb-card ${blue ? 'blue' : ''} ${row ? 'row' : ''}`} style={style}>
      {icon && (
        <span className="cb-icon">
          <Glyph name={c.icon} />
        </span>
      )}
      <T ctx={ctx} path={`${path}.title`} className="cb-cardtitle" style={fs(fitSize(c.title, 1.15, row ? 10 : 14, 2))} />
      <T ctx={ctx} path={`${path}.text`} className="cb-small" style={bs(0.62)} />
      {arrow && <Arrow style={{ position: 'absolute', right: '1cqw', bottom: '1cqw', width: '2.2cqw', height: '2.2cqw' }} light={blue} />}
    </div>
  )
}

/* ───────── cover (and closing page): the big word, the title and a button, three photos ───────── */

function Cover({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cb cb-cover">
      <span className="cb-mark" style={at(15.2, 34, 3.6)} />
      <T ctx={ctx} path="kicker" className="cb-word" style={{ ...at(6.5, 44, 38), ...fs(fitSize(s.kicker, 6.2, 36, 1, { em: 0.6 })) }} />
      <div className="cb-col" style={at(47, 26, 26)}>
        <T ctx={ctx} path="title" className="cb-covertitle" style={fs(fitSize(s.title, 2.2, 26, 4, { em: 0.55 }))} />
        <T ctx={ctx} path="text" className="cb-small" style={bs(0.66)} />
        <div className="cb-pillbtn" style={bs(0.6)}>
          <T ctx={ctx} path="button" as="span" />
          <Arrow style={{ width: '2.3cqw', height: '2.3cqw' }} light />
        </div>
      </div>
      <Pic ctx={ctx} path="images.0" className="bw" style={at(78, 0, 22, 34)} />
      <Pic ctx={ctx} path="images.1" className="bw" style={at(78, 34.5, 22, 38)} />
      <Pic ctx={ctx} path="images.2" className="bw" style={at(78, 73, 22, 27)} />
    </div>
  )
}

/* ───────── intro: heading left, a paragraph right, two photos with a round figure between ───────── */

function Intro({ ctx }) {
  return (
    <div className="ly cb cb-intro">
      <Heading ctx={ctx} style={at(5, 13, 40)} w={40} base={2.9} />
      <T ctx={ctx} path="text" className="cb-small justify" style={{ ...at(54, 13, 41), ...bs(0.66) }} />
      <Pic ctx={ctx} path="images.0" className="bw" style={at(5, 54, 43.5, 46)} />
      <Pic ctx={ctx} path="images.1" className="bw" style={at(50.5, 54, 44.5, 46)} />
      <div className="cb-badge" style={at(43.8, 63, 11.2, 20)}>
        <T ctx={ctx} path="stat.value" className="cb-badgev" style={fs(1.6)} />
        <T ctx={ctx} path="stat.label" className="cb-badgel" style={bs(0.48)} />
      </div>
    </div>
  )
}

/* ───────── solutions: a navy block with the heading, two photos, three cards ───────── */

function Solutions({ ctx }) {
  return (
    <div className="ly cb cb-solutions">
      <span className="cb-navy" style={at(0, 0, 100, 70)} />
      <span className="cb-white" style={at(0, 70, 100, 30)} />
      <Heading ctx={ctx} style={at(6.5, 20, 40)} w={40} light />
      <Pic ctx={ctx} path="images.0" className="bw" style={at(50, 9, 24, 50)} />
      <Pic ctx={ctx} path="images.1" className="bw" style={at(75, 9, 20, 50)} />
      {[0, 1, 2].map((i) => (
        <Card key={i} ctx={ctx} path={`cards.${i}`} blue={i === 1} arrow icon={false} style={at(5.5 + i * 30, 53, 28, 38)} />
      ))}
    </div>
  )
}

/* ───────── strategy: heading and text, a pill photo, a big photo and two cards ───────── */

function Strategy({ ctx }) {
  return (
    <div className="ly cb cb-strategy">
      <Heading ctx={ctx} style={at(6.5, 11, 36)} w={36} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(48, 11, 23), ...bs(0.58) }} />
      <Pic ctx={ctx} path="images.0" className="bw pill" style={at(73.5, 11, 21, 20)} />
      <Pic ctx={ctx} path="images.1" className="bw" style={at(4.5, 39, 41, 54)} />
      <Card ctx={ctx} path="cards.0" style={at(47, 39, 23, 54)} />
      <Card ctx={ctx} path="cards.1" blue style={at(72, 39, 23.5, 54)} />
    </div>
  )
}

/* ───────── value grid: heading, a subhead and text, four cards (the last one blue) ───────── */

function Grid({ ctx }) {
  return (
    <div className="ly cb cb-grid">
      <Heading ctx={ctx} style={at(5, 10, 40)} w={40} />
      <T ctx={ctx} path="subhead" className="cb-cardtitle" style={{ ...at(53, 15, 40), ...fs(0.95) }} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(53, 21, 40), ...bs(0.6) }} />
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} ctx={ctx} path={`cards.${i}`} row blue={i === 3} style={at(5 + (i % 2) * 45.5, 35 + Math.floor(i / 2) * 29, 44, 27)} />
      ))}
    </div>
  )
}

/* ───────── advantage: heading, text and two items; a navy band with two photos and a card ───────── */

function Advantage({ ctx }) {
  return (
    <div className="ly cb cb-advantage">
      <span className="cb-navy" style={at(79, 0, 21, 100)} />
      <Heading ctx={ctx} style={at(6.5, 18, 38)} w={38} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(6.5, 46, 38), ...bs(0.6) }} />
      {[0, 1].map((i) => (
        <div key={i} className="cb-col" style={at(6.5 + i * 19, 62, 17)}>
          <T ctx={ctx} path={`items.${i}.title`} className="cb-itemtitle" style={bs(0.68)} />
          <T ctx={ctx} path={`items.${i}.text`} className="cb-small" style={bs(0.56)} />
        </div>
      ))}
      <Pic ctx={ctx} path="images.0" className="bw" style={at(49, 10, 31, 80)} />
      <Pic ctx={ctx} path="images.1" className="bw" style={at(81.5, 10, 18.5, 80)} />
      <div className="cb-float" style={at(51, 62, 46, 18)}>
        <T ctx={ctx} path="card.title" className="cb-itemtitle" style={bs(0.68)} />
        <T ctx={ctx} path="card.text" className="cb-small" style={bs(0.56)} />
        <Arrow style={{ position: 'absolute', right: '1.4cqw', top: '50%', marginTop: '-1.3cqw', width: '2.6cqw', height: '2.6cqw' }} light />
      </div>
    </div>
  )
}

/* ───────── markets: a navy panel with two points and a button; a card, a photo, a card ───────── */

function Markets({ ctx }) {
  return (
    <div className="ly cb cb-markets">
      <span className="cb-navy" style={at(0, 0, 41, 100)} />
      <div className="cb-col center light" style={at(5, 10, 31)}>
        <T ctx={ctx} path="kicker" className="cb-kicker" style={bs(0.56)} />
        <T ctx={ctx} path="title" className="cb-title" style={fs(fitSize(ctx.slide.title, 2.4, 31, 2, { em: 0.56 }))} />
        {[0, 1].map((i) => (
          <div key={i} className="cb-col center" style={{ marginTop: '2cqw' }}>
            <T ctx={ctx} path={`points.${i}.title`} className="cb-itemtitle" style={bs(0.68)} />
            <T ctx={ctx} path={`points.${i}.text`} className="cb-small" style={bs(0.56)} />
          </div>
        ))}
      </div>
      <div className="cb-pillbtn" style={{ left: '20.5%', top: '81%', transform: 'translateX(-50%)', ...bs(0.56) }}>
        <T ctx={ctx} path="button" as="span" />
        <Arrow style={{ width: '2.3cqw', height: '2.3cqw' }} light />
      </div>
      <Card ctx={ctx} path="cards.0" row style={at(47, 8, 46, 26)} />
      <Pic ctx={ctx} path="image" className="bw" style={at(47, 37, 46, 26)} />
      <Card ctx={ctx} path="cards.1" row style={at(47, 66, 46, 26)} />
    </div>
  )
}

/* ───────── steps: a tall photo left, heading and text, three step cards with pills ───────── */

function Steps({ ctx }) {
  return (
    <div className="ly cb cb-steps">
      <Pic ctx={ctx} path="image" className="bw flat" style={at(0, 0, 20, 100)} />
      <Heading ctx={ctx} style={at(25, 10, 34)} w={34} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(64, 18, 31), ...bs(0.58) }} />
      <span className="cb-dotted" style={at(32, 36, 56, 0.2)} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="cb-group">
          <span className="cb-dot" style={at(32.6 + i * 25, 35.3, 1.1)} />
          <div className="cb-card" style={at(24.5 + i * 25, 41, 23, 50)}>
            <span className="cb-pill" style={bs(0.56)}>{`${t('cb.step')} ${String(i + 1).padStart(2, '0')}`}</span>
            <span style={{ flex: 1 }} />
            <T ctx={ctx} path={`steps.${i}.title`} className="cb-cardtitle" style={fs(fitSize(ctx.slide.steps?.[i]?.title, 1.15, 16, 2))} />
            <T ctx={ctx} path={`steps.${i}.text`} className="cb-small" style={bs(0.56)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── features: the brand and heading left, two photo-and-card rows ───────── */

function Features({ ctx }) {
  return (
    <div className="ly cb cb-features">
      <div className="cb-brandrow" style={{ ...at(6.5, 13, 34), ...fs(1.45) }}>
        <span className="cb-mark sm" />
        <T ctx={ctx} path="brand" as="span" />
      </div>
      <Heading ctx={ctx} style={at(6.5, 36, 32)} w={32} base={2.6} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(6.5, 68, 30), ...bs(0.56) }} />
      {[0, 1].map((i) => (
        <div key={i} className="cb-group">
          <Pic ctx={ctx} path={`images.${i}`} className="bw flat" style={at(42.5, 8 + i * 42, 25, 38)} />
          <div className="cb-card side" style={at(67.5, 8 + i * 42, 25.5, 38)}>
            <span className="cb-pill" style={bs(0.56)}>{`${t('cb.feature')} ${String(i + 1).padStart(2, '0')}`}</span>
            <T ctx={ctx} path={`cards.${i}.title`} className="cb-itemtitle" style={{ marginTop: '1.6cqw', ...bs(0.68) }} />
            <T ctx={ctx} path={`cards.${i}.text`} className="cb-small" style={bs(0.56)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── data: heading, two numbered items on a pale panel, three round photos, a huge figure ───────── */

function Data({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly cb cb-data">
      <Heading ctx={ctx} style={at(5.5, 10, 36)} w={36} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(5.5, 30, 36), ...bs(0.56) }} />
      <span className="cb-pale" style={at(0, 46, 44, 54)} />
      {[0, 1].map((i) => (
        <div key={i} className="cb-group">
          <span className="cb-num" style={{ ...at(7, 58 + i * 19, 3), ...bs(0.6) }}>{String(i + 1).padStart(2, '0')}</span>
          <div className="cb-col" style={at(12, 56.5 + i * 19, 28)}>
            <T ctx={ctx} path={`items.${i}.title`} className="cb-itemtitle" style={bs(0.64)} />
            <T ctx={ctx} path={`items.${i}.text`} className="cb-small" style={bs(0.54)} />
          </div>
        </div>
      ))}
      {[0, 1, 2].map((i) => (
        <Pic key={i} ctx={ctx} path={`images.${i}`} className="bw round ring" style={at(74.5 + i * 6.6, 9, 9, 16)} />
      ))}
      <T ctx={ctx} path="tag" as="span" className="cb-pill solid" style={{ ...at(55, 38, 13), ...bs(0.6) }} />
      <T ctx={ctx} path="note" className="cb-small" style={{ ...at(69, 37.5, 26), ...bs(0.55) }} />
      <T ctx={ctx} path="value" className="cb-huge" style={{ ...at(52, 47, 45), ...fs(fitSize(s.value, 14, 44, 1, { em: 0.66 })) }} />
    </div>
  )
}

/* ───────── vision: heading, text and a numbered list; a large rounded photo ───────── */

function Vision({ ctx }) {
  return (
    <div className="ly cb cb-vision">
      <Heading ctx={ctx} style={at(7, 10, 34)} w={34} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(7, 31, 32), ...bs(0.56) }} />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="cb-listrow" style={at(7, 49 + i * 11, 33)}>
          <span className="cb-num sm" style={bs(0.5)}>{String(i + 1).padStart(2, '0')}</span>
          <T ctx={ctx} path={`items.${i}`} as="span" style={bs(0.78)} />
        </div>
      ))}
      <Pic ctx={ctx} path="image" className="bw big" style={at(46.5, 9, 47, 84)} />
      <Arrow style={at(88.3, 82, 2.8)} />
    </div>
  )
}

/* ───────── success: heading with a round photo and text; a photo; a navy band with a blue card ───────── */

function Success({ ctx }) {
  return (
    <div className="ly cb cb-success">
      <Heading ctx={ctx} style={at(6, 10, 40)} w={40} />
      <Pic ctx={ctx} path="images.0" className="bw round" style={at(6, 36, 6, 10.7)} />
      <T ctx={ctx} path="text" className="cb-small" style={{ ...at(14, 37, 30), ...bs(0.54) }} />
      <Pic ctx={ctx} path="images.1" className="bw flat" style={at(61, 0, 39, 60)} />
      <span className="cb-navy" style={at(0, 60, 100, 40)} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="cb-col light" style={at([7, 28, 79.5][i], 72, 17)}>
          <T ctx={ctx} path={`cols.${i}.title`} className="cb-coltitle" style={bs(0.6)} />
          <T ctx={ctx} path={`cols.${i}.text`} className="cb-small" style={bs(0.52)} />
        </div>
      ))}
      <div className="cb-card blue tall" style={at(54, 39, 21.5, 61)}>
        <span className="cb-icon big">
          <Diamond weight="light" />
        </span>
        <span style={{ flex: 1 }} />
        <T ctx={ctx} path="card.title" className="cb-cardtitle" style={fs(1.1)} />
        <T ctx={ctx} path="card.text" className="cb-small" style={bs(0.54)} />
      </div>
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const CB_RENDER = {
  cbintro: Intro, cbsolutions: Solutions, cbstrategy: Strategy, cbgrid: Grid, cbadvantage: Advantage, cbmarkets: Markets,
  cbsteps: Steps, cbfeatures: Features, cbdata: Data, cbvision: Vision, cbsuccess: Success,
}

/** The design's own cover and closing page (theme.own in templates.js). */
export const CB_OWN = { title: Cover, end: Cover }

/* ───────── sample pages, built from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}
const ICON_ROW = ['chart', 'idea', 'target', 'growth', 'users', 'shield']

/** A filled page of one of the cobalt types (also its cover and closing page), in the interface language. */
export function cbSample(type) {
  const cards = pairs('ly.cards.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const [mediaTitle, mediaText] = parts('ly.media.0')
  const kicker = parts('ly.kicker')[0]
  const long = `${mediaText} ${parts('ly.media.1')[1]} ${t('ly.summary.text')}`
  const icon = (i) => ICON_ROW[i % ICON_ROW.length]
  const withIcons = (xs) => xs.map((x, i) => ({ ...x, icon: icon(i) }))
  switch (type) {
    case 'title':
    case 'end': {
      const [a, b] = type === 'end' ? parts('ly.end') : t('tpl.sample.cobalt').split('|')
      return { type, kicker: 'Qalam', title: `${a}. ${b}`, text: t('ly.summary.text'), button: kicker, images: [null, null, null] }
    }
    case 'cbintro':
      return { type, kicker, title: t('ly.summary.title'), text: `${long} ${long}`, stat: { value: '100+', label: t('ly.stats.title') }, images: [null, null] }
    case 'cbsolutions':
      return { type, kicker, title: t('ly.features.title'), cards: withIcons(cards.slice(0, 3)), images: [null, null] }
    case 'cbstrategy':
      return { type, kicker, title: t('ly.roadmap.title'), text: long, cards: withIcons(cards.slice(1, 3)), images: [null, null] }
    case 'cbgrid':
      return { type, kicker, title: t('ly.cards.title'), subhead: mediaTitle, text: mediaText, cards: withIcons(cards) }
    case 'cbadvantage':
      return { type, kicker, title: t('ly.summary.title'), text: mediaText, items: sum.slice(0, 2), card: sum[2], images: [null, null] }
    case 'cbmarkets':
      return { type, kicker, title: mediaTitle, points: sum.slice(0, 2), button: steps[0].title, cards: withIcons(cards.slice(0, 2)), image: null }
    case 'cbsteps':
      return { type, kicker, title: t('ly.process.title'), text: mediaText, steps: steps.slice(0, 3).map((x) => ({ title: x.title, text: mediaText })), image: null }
    case 'cbfeatures':
      return { type, kicker, title: t('ly.features.title'), text: long, cards: sum.slice(0, 2), images: [null, null] }
    case 'cbdata':
      return { type, kicker, title: t('ly.stats.title'), text: mediaText, items: sum.slice(0, 2), tag: t('ly.chart.title'), note: t('ly.stats.text'), value: '97%', images: [null, null, null] }
    case 'cbvision':
      return { type, kicker, title: mediaTitle, text: mediaText, items: steps.map((x) => x.title), image: null }
    case 'cbsuccess':
      return { type, kicker, title: t('ly.summary.title'), text: mediaText, cols: sum, card: { ...cards[0], icon: 'star' }, images: [null, null] }
    default:
      return null
  }
}
