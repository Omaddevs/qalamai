// «Qizil tun»: the pages of the scripted black-and-red deck (shared/deckScripts.js → ember,
// EMBER_SHAPES says what each page holds). Black ground with red light at the edges (the page
// backgrounds come from theme.byType), thin white guide lines, wide heavy capitals that fade
// downwards, translucent cards. Every page is laid out on the whole slide in % (measured from
// the design); headings shrink with their text (fitSize).
import { ArrowLeft, ArrowRight } from '@phosphor-icons/react'
import { t } from '../../i18n/index.js'
import { ImageSlot, T, get } from '../layoutKit.jsx'
import { at, bs, fitSize, fs } from '../scriptKit.jsx'
import './ember.css'

const WIDE = { em: 0.86 } // Unbounded capitals are wide

/** A heading in wide capitals, sized to its box. */
function Head({ ctx, path = 'title', base, w, lines = 1, className = '', style }) {
  const size = fitSize(get(ctx.slide, path), base, w, lines, WIDE)
  return <T ctx={ctx} path={path} className={`em-head ${className}`} style={{ ...style, ...fs(size) }} />
}

/** A bold first part over a grey rest (the design's two-tone captions), as two blocks. */
const Pair = ({ ctx, path, className = '', style, size = 0.95 }) => (
  <div className={`em-pair ${className}`} style={{ ...style, ...bs(size) }}>
    <T ctx={ctx} path={`${path}.bold`} className="em-b" />
    <T ctx={ctx} path={`${path}.text`} className="em-g" />
  </div>
)

/** Three short calls along the bottom edge (left, centre, right). */
function Tabs({ ctx, top = 88.5 }) {
  const tabs = ctx.slide.tabs ?? []
  const place = [at(6.6, top, 26), { ...at(33.5, top, 33), textAlign: 'center' }, { ...at(67.4, top, 26), textAlign: 'right' }]
  return tabs.map((_, i) => <T key={i} ctx={ctx} path={`tabs.${i}`} className="em-tab" style={{ ...place[i], ...bs(1.1) }} />)
}

/** The thin frame of guide lines with dots at its corners. */
const Frame = ({ x1 = 3.5, x2 = 96.5, y1 = 6, y2 = 93 }) => (
  <>
    <span className="em-line h" style={at(0, y1, 100)} />
    <span className="em-line h" style={at(0, y2, 100)} />
    <span className="em-line v" style={at(x1, 0, 0.1, 100)} />
    <span className="em-line v" style={at(x2, 0, 0.1, 100)} />
    {[[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(([x, y], i) => (
      <span key={i} className="em-dot" style={at(x - 0.3, y - 0.53, 0.6, 1.06)} />
    ))}
  </>
)

/* ───────── 1 · cover ───────── */

function Cover({ ctx }) {
  const s = ctx.slide
  return (
    <div className="ly em em-cover">
      {[29, 48.5, 68.5].map((y) => <span key={y} className="em-line h" style={at(66, y, 34)} />)}
      <span className="em-line v" style={at(66, 29, 0.1, 39.5)} />
      <Pair ctx={ctx} path="corners.0" style={at(6.6, 6.2, 26)} size={1} />
      <Pair ctx={ctx} path="corners.1" className="right" style={at(67.4, 6.2, 26)} size={1} />
      <Head ctx={ctx} base={19} w={56} className="em-cover-title" style={at(6, 28, 60)} />
      <T ctx={ctx} path="subtitle" className="em-sub" style={{ ...at(7, 61.5, 57), ...fs(fitSize(s.subtitle, 2, 56, 1, WIDE)) }} />
      <T ctx={ctx} path="tagline" className="em-b caps" style={{ ...at(7, 72.5, 38), ...bs(1) }} />
      <Pair ctx={ctx} path="blocks.0" style={at(69.8, 31.8, 24)} size={1} />
      <Pair ctx={ctx} path="blocks.1" style={at(69.8, 52.4, 24)} size={1} />
      <Tabs ctx={ctx} />
    </div>
  )
}

/* ───────── 2 · three fields around a big fading title ───────── */

function Fields({ ctx }) {
  const fields = ctx.slide.fields ?? []
  const spots = [[50, 14.5, 32], [26.5, 77.5, 34], [73.5, 77.5, 34]]
  return (
    <div className="ly em em-fields">
      <svg className="em-arcs" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <g fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.12">
          <circle cx="16" cy="52" r="44" />
          <circle cx="144" cy="52" r="44" />
          <circle cx="80" cy="78" r="48" />
          <line x1="42.4" y1="0" x2="42.4" y2="90" />
          <line x1="80" y1="0" x2="80" y2="90" />
          <line x1="117.6" y1="0" x2="117.6" y2="90" />
        </g>
      </svg>
      {fields.map((f, i) => {
        const [cx, top, w] = spots[i]
        return (
          <div key={i} className="em-group">
            <span className="em-dot" style={at(cx - 0.3, top - 2.2, 0.6, 1.06)} />
            <div className={`em-pill ${i ? 'dark' : ''}`} style={at(cx - 10, top, 20, 5.4)}>
              <T ctx={ctx} path={`fields.${i}.tag`} as="span" style={fs(fitSize(f.tag, 1.15, 17, 1, WIDE))} />
            </div>
            <T ctx={ctx} path={`fields.${i}.question`} className="em-b caps center" style={{ ...at(cx - w / 2, top + 7.6, w), ...bs(0.98) }} />
            <T ctx={ctx} path={`fields.${i}.text`} className="em-g center" style={{ ...at(cx - w / 2, top + 11.2, w), ...bs(0.92) }} />
          </div>
        )
      })}
      <Head ctx={ctx} base={8.4} w={80} className="em-fade center" style={at(8, 41.5, 84)} />
      <T ctx={ctx} path="sub" className="em-b caps center" style={{ ...at(15, 55.2, 70), ...fs(fitSize(ctx.slide.sub, 1.5, 70, 1, WIDE)) }} />
    </div>
  )
}

/* ───────── 3 · two-line title, three cards with a picture tab, three calls ───────── */

function Compete({ ctx }) {
  const cards = ctx.slide.cards ?? []
  return (
    <div className="ly em em-compete">
      <svg className="em-arcs" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <g fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="0.14">
          <path d="M60 90 L72 0" />
          <path d="M100 90 L88 0" />
          <path d="M0 74 Q80 60 160 74" />
        </g>
      </svg>
      <Head ctx={ctx} base={6.2} w={78} className="em-fade soft center" style={at(10, 7, 80)} />
      <Head ctx={ctx} path="title2" base={6.2} w={78} className="em-fade soft center" style={at(10, 19, 80)} />
      <T ctx={ctx} path="sub" className="em-b caps center" style={{ ...at(20, 33.6, 60), ...bs(1.1) }} />
      {cards.map((c, i) => {
        const l = 6.5 + i * 30.6
        return (
          <div key={i} className="em-group">
            <div className="em-card em-compete-card" style={at(l, 43, 25.3, 37)}>
              <T ctx={ctx} path={`cards.${i}.title`} className="em-card-title" style={fs(fitSize(c.title, 1.45, 17, 3, WIDE))} />
              <T ctx={ctx} path={`cards.${i}.meta`} className="em-g" style={bs(0.82)} />
              <T ctx={ctx} path={`cards.${i}.bold`} className="em-b small" style={{ marginTop: '1.6cqw', ...bs(0.88) }} />
              <T ctx={ctx} path={`cards.${i}.text`} className="em-g" style={bs(0.88)} />
            </div>
            <div className="em-cell em-logo" style={at(l + 18.5, 41, 5.8, 10)}>
              <ImageSlot ctx={ctx} path={`cards.${i}.image`} frame="round" className="em-img" />
            </div>
          </div>
        )
      })}
      <Tabs ctx={ctx} top={89} />
    </div>
  )
}

/* ───────── 4 · a two-line title with arrows, four staggered numbered cards ───────── */

function Voices({ ctx }) {
  const cards = ctx.slide.cards ?? []
  const s = ctx.slide
  return (
    <div className="ly em em-voices">
      <Frame />
      <svg className="em-arcs" viewBox="0 0 160 90" preserveAspectRatio="none" style={at(0, 0, 100, 100)}>
        <g fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="0.14">
          <path d="M54 34 L64 27" />
          <path d="M0 50 Q40 58 80 52" />
          <path d="M120 90 Q124 50 160 40" />
        </g>
      </svg>
      <div className="em-titlerow" style={at(9.5, 10, 81)}>
        <Head ctx={ctx} base={4.6} w={62} className="em-fade soft" />
        <ArrowLeft className="em-arrow" weight="light" />
      </div>
      <div className="em-titlerow right" style={at(9.5, 22, 81)}>
        <ArrowRight className="em-arrow" weight="light" />
        <Head ctx={ctx} path="title2" base={4.6} w={62} className="em-fade soft" />
      </div>
      {cards.map((c, i) => {
        const low = i % 2 === 1
        const pic = low ? s.images?.[(i - 1) / 2] !== undefined : false
        const box = at(5.3 + i * 22.7, low ? 49.5 : 36, 21, 39)
        return (
          <div key={i} className={`em-card em-voice ${pic ? 'pic' : ''}`} style={box}>
            {pic && (
              <div className="em-cell em-voice-img">
                <ImageSlot ctx={ctx} path={`images.${(i - 1) / 2}`} frame="round" className="em-img" />
              </div>
            )}
            {pic && <span className="em-shade" />}
            <T ctx={ctx} path={`cards.${i}.title`} className="em-b caps em-voice-title" style={bs(0.95)} />
            <T ctx={ctx} path={`cards.${i}.text`} className="em-g em-voice-text" style={bs(0.95)} />
            <span className="em-num">{String(i + 1).padStart(2, '0')}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ───────── closing page: an invitation, two columns, a join card and a picture card ───────── */

function Connect({ ctx }) {
  const s = ctx.slide
  const lines = s.join?.lines ?? []
  return (
    <div className="ly em em-connect">
      <Frame x1={3.6} x2={96.4} y1={6.6} y2={92} />
      <Head ctx={ctx} base={4.9} w={86} className="em-fade side" style={at(7, 9, 88)} />
      <Head ctx={ctx} path="title2" base={4.9} w={86} className="em-fade side" style={at(7, 19.5, 88)} />
      <T ctx={ctx} path="intro" className="em-g" style={{ ...at(7, 34, 24), ...bs(0.98) }} />
      <div className="em-col center" style={{ ...at(35.5, 34, 29), ...bs(0.98) }}>
        <T ctx={ctx} path="cols.0.title" className="em-b caps" />
        <T ctx={ctx} path="cols.0.text" className="em-g" />
      </div>
      <div className="em-col right" style={{ ...at(68, 34, 25), ...bs(0.98) }}>
        <T ctx={ctx} path="cols.1.title" className="em-b caps" />
        <T ctx={ctx} path="cols.1.text" className="em-g" />
      </div>
      <div className="em-join" style={at(10.8, 57, 41.7, 33)} />
      {/* the join title stands on two lines, sized by its longest word so it never reaches the lines beside it */}
      <T ctx={ctx} path="join.title" className="em-head em-join-title" style={{ ...at(13, 59.5, 21), ...fs(Math.min(6.8, ...String(s.join?.title ?? '').split(/\s+/).map((w) => fitSize(w, 6.8, 20.5, 1, WIDE)))) }} />
      {lines.map((_, i) => (
        <Pair key={i} ctx={ctx} path={`join.lines.${i}`} className="em-joinline" style={at(36, 60.5 + i * 7.8, 15)} size={0.9} />
      ))}
      <T ctx={ctx} path="join.text" className="em-b caps" style={{ ...at(13, 83.2, 36), ...bs(0.86) }} />
      <div className="em-scan" style={at(56.6, 57, 40, 33)} />
      <T ctx={ctx} path="scan.title" className="em-scan-title" style={{ ...at(59.5, 61.5, 18), ...fs(fitSize(s.scan?.title, 3.8, 17, 1, WIDE)) }} />
      <T ctx={ctx} path="scan.text" className="em-scan-text" style={{ ...at(59.5, 72.5, 15.5), ...bs(0.92) }} />
      <div className="em-cell" style={at(78.4, 60, 15.6, 27.5)}>
        <ImageSlot ctx={ctx} path="image" frame="round" className="em-img" />
      </div>
    </div>
  )
}

/** The scripted pages, by type (layouts.jsx draws them in every template). */
export const EM_RENDER = { fields: Fields, compete: Compete, voices: Voices }

/** The design's own cover and closing page (theme.own in templates.js). */
export const EM_OWN = { title: Cover, end: Connect }

/* ───────── sample pages, built from the layouts' sample texts ───────── */

const parts = (key) => t(key).split('|')
const pairs = (key, a, b) => {
  const xs = parts(key)
  const out = []
  for (let i = 0; i + 1 < xs.length; i += 2) out.push({ [a]: xs[i], [b]: xs[i + 1] })
  return out
}
const split = (s) => {
  const words = String(s).split(' ')
  const n = words[0].length < 4 ? 2 : 1
  return { bold: words.slice(0, n).join(' '), text: words.slice(n).join(' ') }
}

/** A filled page of one of the ember types (also its cover and closing page), in the interface language. */
export function emSample(type) {
  const cards = pairs('ly.cards.items', 'title', 'text')
  const steps = pairs('ly.process.items', 'title', 'text')
  const sum = pairs('ly.summary.items', 'title', 'text')
  const [, mediaText] = parts('ly.media.0')
  const agenda = parts('ly.agenda.items')
  switch (type) {
    case 'title': {
      const [kicker] = parts('ly.kicker')
      return {
        type, corners: [split(steps[0].text), split(steps[3].text)], title: 'QALAM', subtitle: kicker, tagline: t('ly.summary.text'),
        blocks: [split(mediaText), split(parts('ly.media.1')[1])], tabs: agenda.slice(0, 3),
      }
    }
    case 'fields':
      return { type, title: t('ly.cards.title'), sub: parts('ly.media.1')[0], fields: cards.slice(0, 3).map((c, i) => ({ tag: c.title, question: sum[i].title, text: mediaText })) }
    case 'compete': {
      const [a, ...b] = t('ly.summary.title').split(' ')
      return {
        type, title: a, title2: b.join(' ') || a, sub: t('ly.stats.title'),
        cards: sum.map((x, i) => ({ title: steps[i].title, meta: cards[i].text, bold: x.title, text: x.text, image: null })), tabs: agenda.slice(0, 3),
      }
    }
    case 'voices':
      return { type, title: t('ly.features.title'), title2: t('ly.process.title'), cards: steps.map((x) => ({ title: x.title, text: mediaText })), images: [null, null] }
    case 'end': {
      const [title, subtitle] = parts('ly.end')
      return {
        type, title, title2: subtitle, intro: mediaText, cols: sum.slice(0, 2), image: null,
        join: { title: t('ly.name.end'), lines: steps.slice(0, 3).map((x) => split(x.text)), text: t('ly.summary.text') },
        scan: { title: steps[0].title, text: t('ly.stats.text') },
      }
    }
    default:
      return null
  }
}
