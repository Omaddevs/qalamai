import { useEffect, useMemo, useRef, useState } from 'react'
import ProBadge from '../components/ProBadge.jsx'
import { ArrowRight, ArrowUpRight } from '@phosphor-icons/react'
import Slide from '../editor/Slide.jsx'
import { TEMPLATES, CATEGORIES } from '../editor/templates.js'
import './template-showcase.css'
import { t } from '../i18n/index.js'

const catLabel = (id) => CATEGORIES.find((c) => c.id === id)?.label ?? ''
const CATS = CATEGORIES.filter((c) => c.id !== 'all' && TEMPLATES.some((tpl) => tpl.cat === c.id))

/**
 * The wall shows a picked set, not the whole catalog: every tile is a live slide with its own fonts,
 * and all 87 templates × 2 copies once made the landing page download ~3 MB of fonts and stall phones.
 * Templates are taken in turns from each category (Pro/premium first), so the wall stays varied.
 */
const WALL_SIZE = 24
function wallPick() {
  const queues = CATS.map((c) => {
    const xs = TEMPLATES.filter((tpl) => tpl.cat === c.id)
    return [...xs.filter((x) => x.premium || x.pro), ...xs.filter((x) => !(x.premium || x.pro))]
  })
  const out = []
  for (let i = 0; out.length < WALL_SIZE && queues.some((q) => i < q.length); i++)
    for (const q of queues) if (q[i] && out.length < WALL_SIZE) out.push(q[i])
  return out
}

const slideOf = (tpl) => ({ id: `lp-tpl-${tpl.id}`, type: 'title', title: tpl.sample.title, subtitle: tpl.sample.subtitle, elements: [] })

/** One template tile. Copies used for the seamless loop are hidden from AT and tab order. */
function Tile({ tpl, copy, onStart, show }) {
  return (
    <button
      type="button"
      className="tm-card"
      onClick={onStart}
      tabIndex={copy ? -1 : 0}
      aria-hidden={copy || undefined}
      aria-label={t('tm.startWith', { name: tpl.name })}
    >
      <span className="tm-frame">
        <span className="tm-slide">{show && <Slide slide={slideOf(tpl)} theme={tpl.theme} preview />}</span>
        {tpl.pro && <ProBadge size="sm" className="tm-pro" />}
        <span className="tm-cap">
          <span>
            <b>{tpl.name}</b>
            <small>{catLabel(tpl.cat)}</small>
          </span>
          <i><ArrowUpRight size={14} weight="bold" /></i>
        </span>
      </span>
    </button>
  )
}

function Row({ items, reverse, speed, onStart, show }) {
  return (
    <div className={`tm-row${reverse ? ' rev' : ''}`} style={{ '--speed': `${speed}s` }}>
      <div className="tm-track">
        {items.map((tpl) => <Tile key={tpl.id} tpl={tpl} onStart={onStart} show={show} />)}
        {items.map((tpl) => <Tile key={`c-${tpl.id}`} tpl={tpl} copy onStart={onStart} show={show} />)}
      </div>
    </div>
  )
}

/** Templates wall: two counter-scrolling rows on a slightly tilted plane. */
export function TemplateShowcase({ onStart }) {
  const root = useRef(null)
  const [live, setLive] = useState(false)
  // slides (and their fonts) are drawn only once the wall comes near the screen, then stay
  const [near, setNear] = useState(false)

  // Only animate (and pay for 48 live slides moving) while the wall is on screen.
  useEffect(() => {
    const el = root.current
    if (!el || !('IntersectionObserver' in window)) { setLive(true); setNear(true); return }
    const io = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { rootMargin: '120px' })
    const soon = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      setNear(true)
      soon.disconnect()
    }, { rootMargin: '700px 0px' })
    io.observe(el)
    soon.observe(el)
    return () => {
      io.disconnect()
      soon.disconnect()
    }
  }, [])

  // Split the list between the rows so no template shows twice on screen.
  const [a, b] = useMemo(() => {
    const picked = wallPick()
    return [picked.filter((_, i) => i % 2 === 0), picked.filter((_, i) => i % 2 === 1)]
  }, [])

  return (
    // `live` sits on the root as a data attribute: the landing's reveal observer adds `.in`
    // to `.lp-reveal` by hand, and a React-driven className there would wipe it on re-render.
    <div className="tm" ref={root} data-live={live || undefined}>
      <div className="tm-wall lp-reveal">
        <span className="tm-glow g1" aria-hidden="true" />
        <span className="tm-glow g2" aria-hidden="true" />
        <div className="tm-plane">
          <Row items={a} speed={70} onStart={onStart} show={near} />
          <Row items={b} speed={84} reverse onStart={onStart} show={near} />
        </div>
      </div>

      <div className="tm-foot lp-reveal">
        <div className="tm-cats" aria-label={t('tm.cats')}>
          {CATS.map((c) => (
            <span key={c.id}>{c.label}<sup>{TEMPLATES.filter((tpl) => tpl.cat === c.id).length}</sup></span>
          ))}
        </div>
        <button type="button" className="tm-cta" onClick={onStart}>
          {t('tm.all')}
          <span className="tm-count">{TEMPLATES.length}</span>
          <ArrowRight size={15} weight="bold" />
        </button>
      </div>
    </div>
  )
}

/* ───────── audiences ───────── */
