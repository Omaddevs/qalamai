import { useEffect, useRef } from 'react'
import { Check, Sparkle, GraduationCap, CloudCheck, FileArrowDown } from '@phosphor-icons/react'
import { t } from '../i18n/index.js'
import './tablet-showcase.css'

/**
 * Hero showcase: the real home screen on a tablet held in two hands (public/hero-tablet*.webp, transparent PNG
 * source). On scroll the tablet rises from a tilted 3D pose to face the reader; the pointer tilts it a little,
 * the floating cards sit at different depths so they drift with parallax, and a light sweep crosses the screen.
 * All motion is written to CSS variables from one rAF loop, and none of it runs with reduced motion.
 */
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function TabletShowcase() {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el || reduced()) { el?.style.setProperty('--p', '1'); return }
    let raf = 0
    let visible = true
    // current and target values, eased toward each other every frame
    const cur = { p: 0, mx: 0, my: 0 }
    const tgt = { p: 0, mx: 0, my: 0 }
    const finePointer = window.matchMedia?.('(pointer: fine)').matches

    const measure = () => {
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight || 800
      // 0 when the top of the stage reaches the bottom of the screen, 1 when it is a third of the way up
      tgt.p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.62)))
    }
    const onMove = (e) => {
      const r = el.getBoundingClientRect()
      tgt.mx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      tgt.my = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      kick()
    }
    const onLeave = () => { tgt.mx = 0; tgt.my = 0; kick() }

    const tick = () => {
      raf = 0
      measure()
      let moving = false
      for (const k of ['p', 'mx', 'my']) {
        const d = tgt[k] - cur[k]
        if (Math.abs(d) > 0.0008) { cur[k] += d * 0.09; moving = true } else cur[k] = tgt[k]
      }
      el.style.setProperty('--p', cur.p.toFixed(4))
      el.style.setProperty('--mx', cur.mx.toFixed(4))
      el.style.setProperty('--my', cur.my.toFixed(4))
      if (moving && visible) raf = requestAnimationFrame(tick)
    }
    const kick = () => { if (!raf && visible) raf = requestAnimationFrame(tick) }

    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick() }, { rootMargin: '120px' })
    io.observe(el)
    window.addEventListener('scroll', kick, { passive: true })
    window.addEventListener('resize', kick)
    if (finePointer) {
      window.addEventListener('pointermove', onMove, { passive: true })
      document.documentElement.addEventListener('pointerleave', onLeave)
    }
    kick()
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      window.removeEventListener('scroll', kick)
      window.removeEventListener('resize', kick)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div className="ts-stage" ref={ref}>
      <div className="ts-backdrop" aria-hidden="true">
        <span className="ts-orb ts-orb-lime" />
        <span className="ts-orb ts-orb-violet" />
        <span className="ts-ring" style={{ '--i': 0 }} />
        <span className="ts-ring" style={{ '--i': 1 }} />
        <span className="ts-ring" style={{ '--i': 2 }} />
        <span className="ts-grid" />
      </div>

      <div className="ts-scene">
        <div className="ts-device">
          <img
            className="ts-img"
            src="/hero-tablet.webp"
            srcSet="/hero-tablet-1000.webp 1000w, /hero-tablet.webp 1797w"
            sizes="(max-width: 760px) 100vw, 1180px"
            width="1797"
            height="875"
            alt={t('pm.tabletAlt')}
            decoding="async"
            draggable="false"
          />
          <span className="ts-glare" aria-hidden="true" />

          <div className="ts-chip ts-chip-a" aria-hidden="true">
            <span className="ts-chip-ico ts-ico-lime"><Sparkle size={15} weight="fill" /></span>
            {t('pm.genDone', { n: 6 })}
            <Check size={14} weight="bold" className="ts-ok" />
          </div>
          <div className="ts-chip ts-chip-b" aria-hidden="true">
            <span className="ts-files">
              <i className="f-pptx">PPTX</i><i className="f-docx">DOCX</i><i className="f-pdf">PDF</i>
            </span>
            <FileArrowDown size={16} weight="bold" />
          </div>
          <div className="ts-chip ts-chip-c" aria-hidden="true">
            <span className="ts-chip-ico ts-ico-violet"><GraduationCap size={15} weight="fill" /></span>
            {t('hx.trust1')}
          </div>
          <div className="ts-chip ts-chip-d" aria-hidden="true">
            <span className="ts-chip-ico ts-ico-dark"><CloudCheck size={15} weight="fill" /></span>
            {t('pm.saved')}
          </div>
        </div>
      </div>
      <div className="ts-floor" aria-hidden="true" />
    </div>
  )
}
