// «Qizil korporativ»: the pages of the scripted red corporate deck (shared/deckScripts.js → scarlet,
// SCARLET_SHAPES says what each page holds). Light grey pages with white rounded cards, a glass header
// bar (the subject as the logo, the plan items with the page's own one in bold), full-bleed photos with
// red circles and a two-word motto, dark glass captions on photos. Every page is laid out in page %.
import { Fragment } from 'react'
import { ArrowUpRight } from '@phosphor-icons/react'
import { t } from '../../i18n/index.js'
import { ImageSlot, T } from '../layoutKit.jsx'
import { at, bs, fitSize, fs } from '../scriptKit.jsx'
import './scarlet.css'

const Pic = ({ ctx, path = 'image', style, className = '' }) => (
  <div className={`sc-cell ${className}`} style={style}>
    <ImageSlot ctx={ctx} path={path} frame="round" className="sc-img" />
  </div>
)

const Arrow = ({ style }) => (
  <span className="sc-arrow" style={style}>
    <ArrowUpRight weight="bold" />
  </span>
)

/** The header bar: the subject as the logo, the plan items (the page's own in bold). */
function Header({ ctx, glass = false }) {
  const s = ctx.slide
  const nav = s.nav ?? []
  return (
    <div className={`sc-header ${glass ? 'glass' : ''}`} style={at(1.2, 2, 97.6, 7.2)}>
      <span className="sc-logo" style={fs(1.3)}>
        <span className="sc-logodot" />
        <T ctx={ctx} path={s.type === 'title' ? 'kicker' : 'brand'} as="span" />
      </span>
      <span className="sc-nav" style={bs(0.5)}>
        {nav.map((_, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="sc-sep">|</span>}
            <T ctx={ctx} path={`nav.${i}`} as="span" className={i === s.navOn ? 'on' : ''} />
          </Fragment>
        ))}
      </span>
    </div>
  )
}

/** The motto at the bottom left of a photo page: bold short words, a light line under them. */
function Motto({ ctx, style, base = 3.6, w = 34 }) {
  const s = ctx.slide
  // one word a line, as in «Progressive. / Integrated.»: sized by the longest word
  const all = String(s.title ?? '').split(/\s+/).filter(Boolean)
  const words = all.length
  const word = all.reduce((a, b) => ([...b].length > [...a].length ? b : a), '')
  return (
    <div className="sc-motto" style={style}>
      <T ctx={ctx} path="title" className="sc-mottotitle" style={fs(fitSize(word, base * Math.min(1, 3 / Math.max(1, words)), w, 1, { em: 0.6 }))} />
      <T ctx={ctx} path="subtitle" className="sc-mottosub" style={fs(fitSize(s.subtitle, base * 0.55, w + 10, 1, { em: 0.52 }))} />
    </div>
  )
}

/* ───────── cover, section and closing pages: a full photo, red circles and the motto ───────── */

/** `look`: cover (a half circle under the header, a big circle right), section (a circle in the middle,
 *  a half circle at the left edge), curtain (red folds left, the photo right). */
function PhotoPage({ ctx, look }) {
  return (
    <div className={`ly sc sc-photo ${look}`}>
      {look === 'curtain' && <span className="sc-curtain" style={at(0, 0, 100, 100)} />}
      <Pic ctx={ctx} className={`flat ${look === 'curtain' ? 'fade' : ''}`} style={look === 'curtain' ? at(38, 0, 62, 100) : at(0, 0, 100, 100)} />
      <span className="sc-shade" style={at(0, 0, 100, 100)} />
      {look === 'cover' && (
        <>
          <span className="sc-circle" style={at(17, -13, 13)} />
          <span className="sc-circle" style={at(66, 22, 33)} />
        </>
      )}
      {look === 'section' && (
        <>
          <span className="sc-circle" style={at(-6, 30, 12)} />
          <span className="sc-circle" style={at(50, 34, 21)} />
        </>
      )}
      {look === 'curtain' && <span className="sc-circle deep" style={at(40, 30, 24)} />}
      <Header ctx={ctx} glass />
      <Motto ctx={ctx} style={{ left: '5.5%', bottom: look === 'section' ? '6%' : '8%', width: '46%' }} base={look === 'section' ? 3 : 3.6} />
    </div>
  )
}

const Cover = ({ ctx }) => <PhotoPage ctx={ctx} look="cover" />
const Section = ({ ctx }) => <PhotoPage ctx={ctx} look="section" />
const End = ({ ctx }) => <PhotoPage ctx={ctx} look="curtain" />

/* ───────── portfolio: a tall title card, a photo, three cards ───────── */

function Portfolio({ ctx }) {
  return (
    <div className="ly sc sc-grey">
      <Header ctx={ctx} />
      <div className="sc-card" style={at(1.2, 11.4, 31, 86.6)}>
        <T ctx={ctx} path="title" className="sc-cardtitle" style={fs(fitSize(ctx.slide.title, 1.15, 22, 2, { em: 0.56 }))} />
        <span style={{ flex: 1 }} />
        <T ctx={ctx} path="text" className="sc-small" style={bs(0.6)} />
      </div>
      <Arrow style={at(29.4, 12.6, 2.2)} />
      <Pic ctx={ctx} className="dots" style={at(33, 11.4, 33.2, 42.6)} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="sc-card" style={[at(33, 54.8, 33.2, 43.2), at(67, 11.4, 31.8, 42.6), at(67, 54.8, 31.8, 43.2)][i]}>
          <T ctx={ctx} path={`cards.${i}.title`} className="sc-itemtitle" style={bs(0.72)} />
          <T ctx={ctx} path={`cards.${i}.text`} className="sc-small" style={bs(0.56)} />
        </div>
      ))}
    </div>
  )
}

/* ───────── split: a statement and a paragraph in a white card; a photo with a dark caption ───────── */

function Split({ ctx, titled = false }) {
  const s = ctx.slide
  return (
    <div className="ly sc sc-grey">
      <Header ctx={ctx} />
      <div className="sc-card" style={at(1.2, 11.4, 47.8, 86.6)}>
        {titled ? (
          <T ctx={ctx} path="title" className="sc-cardtitle" style={fs(fitSize(s.title, 1.1, 38, 2, { em: 0.55 }))} />
        ) : (
          <T ctx={ctx} path="lead" className="sc-lead" style={fs(fitSize(s.lead, 1.2, 38, 4, { em: 0.52 }))} />
        )}
        <span style={{ flex: 1 }} />
        <T ctx={ctx} path="text" className={titled ? 'sc-body' : 'sc-small'} style={{ ...bs(titled ? 0.78 : 0.62), paddingRight: '3cqw' }} />
      </div>
      <Arrow style={at(45.2, 92.2, 2.3)} />
      <Pic ctx={ctx} style={at(49.8, 11.4, 49, 86.6)} />
      <div className="sc-caption" style={{ left: '51.6%', bottom: '3.4%', width: '45.4%', minHeight: '14%', maxHeight: '40%' }}>
        <T ctx={ctx} path="caption" style={bs(0.6)} />
      </div>
    </div>
  )
}
const Design = ({ ctx }) => <Split ctx={ctx} titled />

/* ───────── divisions: six items on grey glass columns, two photos ───────── */

function Divisions({ ctx }) {
  const col = (x) => 1.2 + x * 19.6
  const Item = ({ i, style, grow = false }) => (
    <div className={`sc-div ${grow ? 'grow' : ''}`} style={style}>
      <T ctx={ctx} path={`items.${i}.title`} className="sc-divtitle" style={bs(0.74)} />
      {grow && <span style={{ flex: 1 }} />}
      <T ctx={ctx} path={`items.${i}.text`} className="sc-divtext" style={bs(0.54)} />
    </div>
  )
  return (
    <div className="ly sc sc-grey">
      <span className="sc-dark" style={at(1.2, 11.4, 97.6, 86.6)} />
      <Header ctx={ctx} />
      {[0, 1, 2, 3, 4].map((x) => (
        <span key={x} className="sc-glass" style={at(col(x), 11.4, 19.2, 86.6)} />
      ))}
      <Item i={0} style={at(col(0), 11.4, 19.2, 43)} />
      <Pic ctx={ctx} path="images.0" className="flat" style={at(col(0), 55, 19.2, 43)} />
      <Item i={1} grow style={at(col(1), 11.4, 19.2, 86.6)} />
      <Item i={2} grow style={at(col(2), 11.4, 19.2, 86.6)} />
      <Pic ctx={ctx} path="images.1" className="flat" style={at(col(3), 11.4, 19.2, 43)} />
      <Item i={3} grow style={at(col(3), 55, 19.2, 43)} />
      <Item i={4} style={at(col(4), 11.4, 19.2, 43)} />
      <Item i={5} grow style={at(col(4), 55, 19.2, 43)} />
    </div>
  )
}

/* ───────── columns: three photos with their labels, a white card of text under each ───────── */

function Columns({ ctx }) {
  return (
    <div className="ly sc sc-grey">
      <Header ctx={ctx} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="sc-group">
          <Pic ctx={ctx} path={`cols.${i}.image`} className="top" style={at(1.2 + i * 32.6, 11.4, 32.2, 40)} />
          <span className="sc-shade top" style={at(1.2 + i * 32.6, 11.4, 32.2, 16)} />
          <T ctx={ctx} path={`cols.${i}.title`} className="sc-label" style={{ ...at(2.4 + i * 32.6, 13.4, 29), ...bs(0.74) }} />
          <div className="sc-card bottom" style={at(1.2 + i * 32.6, 51.4, 32.2, 46.6)}>
            <T ctx={ctx} path={`cols.${i}.text`} className="sc-small" style={bs(0.72)} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ───────── circles: a red page, black and photo circles, the title in capitals ───────── */

function Circles({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly sc sc-red">
      <span className="sc-ball" style={at(44, 2, 16)} />
      <span className="sc-ball" style={at(84, -6, 17)} />
      <span className="sc-ball" style={at(49, 46, 14)} />
      <span className="sc-ball" style={at(86, 70, 13)} />
      <Pic ctx={ctx} path="images.0" className="round" style={at(60, 12, 24)} />
      <Pic ctx={ctx} path="images.1" className="round" style={at(83, 30, 16)} />
      <Pic ctx={ctx} path="images.2" className="round" style={at(68, 64, 16)} />
      <Header ctx={ctx} glass />
      <div className="sc-motto" style={{ left: '3.6%', bottom: '17%', width: '46%' }}>
        <T ctx={ctx} path="title" className="sc-caps" style={fs(fitSize(s.title, 3.1, 44, 2, { em: 0.66 }))} />
        <T ctx={ctx} path="subtitle" className="sc-capsub" style={fs(fitSize(s.subtitle, 1.75, 44, 1, { em: 0.52 }))} />
      </div>
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const SC_RENDER = {
  scportfolio: Portfolio, scsection: Section, scsplit: Split, scdivisions: Divisions, sccolumns: Columns,
  sccircles: Circles, scdesign: Design, scfeature: Cover,
}

/** The design's own cover and closing page (theme.own in templates.js). */
export const SC_OWN = { title: Cover, end: End }

/* ───────── sample pages, built from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}

/** A filled page of one of the scarlet types (also its cover and closing page), in the interface language. */
export function scSample(type) {
  const cards = pairs('ly.cards.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const [mediaTitle, mediaText] = parts('ly.media.0')
  const other = parts('ly.media.1')[1]
  const nav = parts('ly.agenda.items').slice(0, 5)
  const head = { brand: 'Qalam', nav, navOn: 1 }
  const [a, b] = t('tpl.sample.scarlet').split('|')
  switch (type) {
    case 'title':
      return { type, kicker: 'Qalam', title: a, subtitle: b, nav, navOn: 0, image: null }
    case 'end':
      return { type, ...head, title: parts('ly.end')[0], subtitle: parts('ly.end')[1], image: null }
    case 'scsection':
    case 'scfeature':
      return { type, ...head, title: a, subtitle: mediaTitle, image: null }
    case 'scportfolio':
      return { type, ...head, title: t('ly.cards.title'), text: `${mediaText} ${other}`, image: null, cards: cards.slice(0, 3) }
    case 'scsplit':
      return { type, ...head, lead: t('ly.summary.text'), text: `${mediaText} ${other}`, caption: mediaText, image: null }
    case 'scdesign':
      return { type, ...head, title: mediaTitle, text: `${mediaText} ${other}`, caption: other, image: null }
    case 'scdivisions':
      return { type, ...head, items: [...cards, ...sum].slice(0, 6), images: [null, null] }
    case 'sccolumns':
      return { type, ...head, cols: steps.slice(0, 3).map((x) => ({ ...x, text: `${x.text} ${mediaText}`, image: null })) }
    case 'sccircles':
      return { type, ...head, title: t('ly.stats.title').split(' ')[0], subtitle: mediaTitle, images: [null, null, null] }
    default:
      return null
  }
}
