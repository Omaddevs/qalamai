// «Jonli statistika»: the project's real numbers in an endless carousel of stat tiles (same look as
// Facts.jsx). Read from GET /api/v1/site/stats and re-read every 20 s while the tab is visible, so a new
// sign-up or a new presentation shows up on the page with a count-up and a lime "+1".
// Nothing is shown when the numbers can't be loaded: the section never falls back to made-up figures.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Globe, Lightning, UsersThree } from '@phosphor-icons/react'
import { apiUrl } from '../api.js'
import { TOOL_UI, TOOL_ORDER } from '../files/toolMeta.js'
import { formatNumber, getLang, t } from '../i18n/index.js'
import { localeOf } from '../../shared/i18n.js'
import './live-stats.css'

const POLL = 20_000
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const HEX = {
  purple: '#8b5cf6', indigo: '#6366f1', sky: '#3d9ff0', red: '#e5484d', amber: '#f5a524',
  green: '#3fb760', orange: '#f26b4b', pink: '#e8456f', emerald: '#2bb069', teal: '#12b398',
}

/** The live numbers; null until the first answer, and again if the API can't be reached at first. */
function useStats() {
  const [data, setData] = useState(null)
  useEffect(() => {
    let alive = true
    let timer
    const load = async () => {
      clearTimeout(timer)
      try {
        const res = await fetch(apiUrl('/api/v1/site/stats'), { headers: { 'x-lang': getLang() } })
        if (res.ok) {
          const next = await res.json()
          if (alive) setData(next)
        }
      } catch {
        /* keep the last numbers */
      }
      if (alive && document.visibilityState === 'visible') timer = setTimeout(load, POLL)
    }
    const onVis = () => document.visibilityState === 'visible' && load()
    load()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  return data
}

/** Becomes true once the element scrolls into view (and stays true). */
function useSeen(ref, ready) {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !ready) return
    if (reducedMotion() || !('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); io.disconnect() }
    }, { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, ready])
  return seen
}

/**
 * A number that counts up: from 0 the first time it is seen, then from the old value whenever the
 * live value grows, with a "+N" chip that floats away.
 */
function Count({ to, run, delay = 0 }) {
  const [v, setV] = useState(reducedMotion() ? to : 0)
  const [bump, setBump] = useState(null)
  const shown = useRef(reducedMotion() ? to : 0)
  const first = useRef(true)
  useEffect(() => {
    if (!run) return
    const from = shown.current
    if (from === to) return
    if (!first.current && to > from) setBump({ n: to - from, k: Date.now() })
    const wait = first.current ? delay : 0
    first.current = false
    if (reducedMotion()) { shown.current = to; setV(to); return }
    let raf
    let start
    const dur = from === 0 ? 1600 : 900
    const tick = (now) => {
      if (start === undefined) start = now + wait
      const p = Math.min(1, Math.max(0, (now - start) / dur))
      const x = Math.round(from + (to - from) * (1 - Math.pow(2, -10 * p)))
      shown.current = x
      setV(x)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, run, delay])
  return (
    <span className="ls-count">
      <span className="ls-count-v">{formatNumber(v)}</span>
      {bump && <span key={bump.k} className="ls-bump">+{formatNumber(bump.n)}</span>}
    </span>
  )
}

/* ───────── country names and flags ───────── */

const flagOf = (code) => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌐')

// Browsers often ship without Uzbek region names (Chrome falls back to English), and Intl writes
// Uzbek in the old Latin letters anyway — so the countries visitors come from most get our own names.
const UZ_NAMES = {
  UZ: 'Özbekiston', RU: 'Rossiya', KZ: 'Qozoğiston', TJ: 'Tojikiston', KG: 'Qirğiziston', TM: 'Turkmaniston', // i18n-ignore (Uzbek-only names)
  AF: 'Afğoniston', AZ: 'Ozarbayjon', TR: 'Turkiya', US: 'AQŞ', GB: 'Buyuk Britaniya', DE: 'Germaniya', // i18n-ignore (Uzbek-only names)
  FR: 'Fransiya', IT: 'Italiya', ES: 'Ispaniya', PL: 'Polşa', UA: 'Ukraina', BY: 'Belarus', KR: 'Janubiy Koreya', // i18n-ignore (Uzbek-only names)
  JP: 'Yaponiya', CN: 'Xitoy', IN: 'Hindiston', PK: 'Pokiston', IR: 'Eron', AE: 'BAA', SA: 'Saudiya Arabistoni', // i18n-ignore (Uzbek-only names)
  EG: 'Misr', ID: 'Indoneziya', MY: 'Malayziya', CA: 'Kanada', AU: 'Avstraliya', NL: 'Niderlandiya', // i18n-ignore (Uzbek-only names)
  CZ: 'Çexiya', LT: 'Litva', LV: 'Latviya', EE: 'Estoniya', GE: 'Gruziya', AM: 'Armaniston', MN: 'Moğuliston', // i18n-ignore (Uzbek-only names)
  BR: 'Braziliya', MX: 'Meksika', IL: 'Isroil', SE: 'Şvetsiya', FI: 'Finlyandiya', CH: 'Şveytsariya', AT: 'Avstriya', // i18n-ignore (Uzbek-only names)
}
// Intl's old Latin letters → the site's new ones (Oʻzbekiston → Özbekiston), for codes not in the table.
const newLatin = (s) =>
  s
    .replace(/O[ʻ‘'`]/g, 'Ö').replace(/o[ʻ‘'`]/g, 'ö')
    .replace(/G[ʻ‘'`]/g, 'Ğ').replace(/g[ʻ‘'`]/g, 'ğ')
    .replace(/S[hH]/g, 'Ş').replace(/sh/g, 'ş')
    .replace(/C[hH]/g, 'Ç').replace(/ch/g, 'ç')
// Central Asian languages fall back to Russian names rather than English ones when the browser lacks them.
const FALLBACK = { 'uz-cyrl': 'ru', kk: 'ru', ky: 'ru', tg: 'ru' }

function useCountryName() {
  const lang = getLang()
  return useMemo(() => {
    let names = null
    try { names = new Intl.DisplayNames([localeOf(lang), FALLBACK[lang] ?? 'en'], { type: 'region' }) } catch { /* old browser */ }
    return (code) => {
      if (lang === 'uz' && UZ_NAMES[code]) return UZ_NAMES[code]
      let name = code
      try { name = names?.of(code) ?? code } catch { /* unknown code */ }
      return lang === 'uz' ? newLatin(name) : name
    }
  }, [lang])
}

/* ───────── visuals ───────── */

/** 14 day bars (the newest on the right), scaled to the busiest day. */
function Bars({ values, tone = 'lime' }) {
  const max = Math.max(1, ...values)
  return (
    <div className={`ls-bars ls-bars-${tone}`} aria-hidden="true">
      {values.map((n, i) => (
        <span key={i} style={{ '--k': i, '--h': `${Math.max(8, (n / max) * 100)}%` }} className={n ? 'on' : ''} />
      ))}
    </div>
  )
}

/** Smooth area line of the last 14 days. */
function Spark({ values }) {
  const W = 260
  const H = 84
  const max = Math.max(1, ...values)
  const pts = values.map((n, i) => [(i / (values.length - 1)) * W, H - 6 - (n / max) * (H - 18)])
  const d = pts.reduce((acc, [x, y], i) => {
    if (!i) return `M${x},${y}`
    const [px, py] = pts[i - 1]
    const cx = (px + x) / 2
    return `${acc} C${cx},${py} ${cx},${y} ${x},${y}`
  }, '')
  const [lx, ly] = pts[pts.length - 1]
  return (
    <svg className="ls-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="ls-spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c6f432" stopOpacity="0.55" />
          <stop offset="1" stopColor="#c6f432" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${W},${H} L0,${H} Z`} fill="url(#ls-spark-fill)" />
      <path d={d} fill="none" stroke="#0b0b0d" strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r="4.5" className="ls-spark-dot" />
    </svg>
  )
}

function Countries({ list }) {
  const name = useCountryName()
  const max = Math.max(1, ...list.map((c) => c.n))
  return (
    <ol className="ls-countries" aria-hidden="true">
      {list.map((c, i) => (
        <li key={c.code} style={{ '--k': i, '--w': `${Math.max(6, (c.n / max) * 100)}%` }}>
          <span className="ls-flag">{flagOf(c.code)}</span>
          <span className="ls-cname">{name(c.code)}</span>
          <span className="ls-cbar"><i /></span>
          <b>{formatNumber(c.n)}</b>
        </li>
      ))}
    </ol>
  )
}

const SLIDES = ['#8b5cf6', '#12b398', '#f26b4b', '#3d9ff0', '#e8456f']
function SlideFan() {
  return (
    <div className="ls-fan" aria-hidden="true">
      {SLIDES.map((c, i) => (
        <span key={c} style={{ '--c': c, '--k': i - 2 }}>
          <i /><b /><b className="s" />
        </span>
      ))}
    </div>
  )
}

function PageStack({ accent }) {
  return (
    <div className="ls-pages" aria-hidden="true" style={{ '--c': accent }}>
      {[0, 1, 2].map((k) => (
        <span key={k} style={{ '--k': k }}>
          <i />
          <b /><b /><b className="s" /><b /><b className="s" />
        </span>
      ))}
    </div>
  )
}

function Typing() {
  return (
    <div className="ls-doc" aria-hidden="true">
      <i />
      {[92, 100, 84, 96, 60].map((w, k) => (
        <b key={k} style={{ '--w': `${w}%`, '--k': k }} />
      ))}
    </div>
  )
}

function ToolWave() {
  return (
    <div className="ls-tools" aria-hidden="true">
      {TOOL_ORDER.slice(0, 12).map((id, i) => {
        const tool = TOOL_UI[id]
        return (
          <span key={id} style={{ '--c': HEX[tool.color] ?? '#6366f1', '--k': i }}>
            <tool.icon size={15} weight="duotone" />
          </span>
        )
      })}
    </div>
  )
}

/** Donut of what was made: presentations, coursework, essays, everything else. */
function MadeRing({ made }) {
  const other = Math.max(0, made.total - made.presentations - made.coursework - made.essays)
  const parts = [made.presentations, made.coursework, made.essays, other]
  const sum = Math.max(1, parts.reduce((a, n) => a + n, 0))
  const R = 38
  const C = 2 * Math.PI * R
  let off = 0
  return (
    <svg className="ls-ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r={R} className="ls-ring-bg" />
      {parts.map((n, i) => {
        const len = (n / sum) * C
        const el = <circle key={i} cx="50" cy="50" r={R} className={`ls-ring-p p${i}`} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} />
        off += len
        return el
      })}
    </svg>
  )
}

/* ───────── section ───────── */

function Tile({ tile, run, i, dup }) {
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
  }
  return (
    <article className={`ls-tile ls-t-${tile.key}${tile.tone ? ` ${tile.tone}` : ''}`} style={{ '--i': i }} onPointerMove={onMove} aria-hidden={dup || undefined}>
      {tile.chip && <span className="ls-chip">{tile.chip}</span>}
      <div className="ls-vis">{tile.visual}</div>
      <div className="ls-copy">
        <div className="ls-num">
          <Count to={tile.n} run={run} delay={i * 90} />
          {tile.unit && <span className="ls-unit">{tile.unit}</span>}
        </div>
        <div className="ls-label">{tile.label}</div>
        <div className="ls-sub">{tile.sub}</div>
      </div>
    </article>
  )
}

export default function LiveStats() {
  const data = useStats()
  const root = useRef(null)
  const seen = useSeen(root, Boolean(data))
  if (!data) return <div ref={root} className="ls-wait" />

  const live = <><span className="ls-pulse" /> {t('lp.st.live')}</>
  const tiles = [
    {
      key: 'users', tone: 'dark', n: data.users.total, chip: live,
      visual: <Bars values={data.users.daily} />,
      label: t('lp.st.users'),
      sub: <><UsersThree size={13} weight="duotone" />{t('lp.st.usersSub', { n: formatNumber(data.users.today) })}</>,
    },
    {
      key: 'visitors', n: data.visitors.total,
      chip: <><span className="ls-pulse" /> {t('lp.st.online', { n: formatNumber(data.visitors.online) })}</>,
      visual: <Spark values={data.visitors.daily} />,
      label: t('lp.st.visitors'), sub: t('lp.st.visitorsSub', { n: formatNumber(data.visitors.today) }),
    },
    data.countries.length > 0 && {
      key: 'countries', n: data.countryCount, unit: t('lp.st.countryUnit'),
      visual: <Countries list={data.countries} />,
      label: t('lp.st.countries'), sub: <><Globe size={13} weight="duotone" />{t('lp.st.countriesSub')}</>,
    },
    {
      key: 'decks', n: data.made.presentations, visual: <SlideFan />,
      label: t('lp.st.decks'), sub: <><Lightning size={12} weight="fill" />{t('lp.st.decksSub')}</>,
    },
    {
      key: 'course', n: data.made.coursework, visual: <PageStack accent="#6366f1" />,
      label: t('lp.st.course'), sub: t('lp.st.courseSub'),
    },
    {
      key: 'essays', n: data.made.essays, visual: <Typing />,
      label: t('lp.st.essays'), sub: t('lp.st.essaysSub'),
    },
    {
      key: 'tools', n: data.tools, visual: <ToolWave />,
      label: t('lp.st.tools'), sub: t('lp.st.toolsSub'),
    },
    {
      key: 'made', tone: 'lime', n: data.made.total, visual: <MadeRing made={data.made} />,
      label: t('lp.st.made'), sub: t('lp.st.madeSub'),
    },
  ].filter(Boolean)

  return (
    <section ref={root} className={`lp-section ls${seen ? ' seen' : ''}`} id="statistika" aria-label={t('lp.st.aria')}>
      <div className="lp-head">
        <span className="lp-eyebrow ls-eyebrow"><span className="ls-pulse" /> {t('lp.st.eyebrow')}</span>
        <h2 className="lp-h2">{t('lp.st.title1')} <em>{t('lp.st.titleEm')}</em></h2>
        <p>{t('lp.st.lead')}</p>
      </div>
      <div className="ls-rail">
        <div className="ls-track" style={{ '--n': tiles.length }}>
          {tiles.map((tile, i) => <Tile key={tile.key} tile={tile} run={seen} i={i} />)}
          {/* the second copy makes the loop seamless; screen readers skip it */}
          {tiles.map((tile, i) => <Tile key={`${tile.key}-2`} tile={tile} run={seen} i={i} dup />)}
        </div>
      </div>
    </section>
  )
}
