// «Who it is for» cards under the template wall. Apart from TemplateShowcase.jsx so the landing can
// draw them right away while the template wall (slide renderer + catalog) loads on demand.
import { useEffect, useRef } from 'react'
import { Student, ChalkboardTeacher, Briefcase, ArrowUpRight } from '@phosphor-icons/react'
import './template-showcase.css'
import { t } from '../i18n/index.js'

const AUDIENCE_ICONS = [Student, ChalkboardTeacher, Briefcase]
const audience = () =>
  AUDIENCE_ICONS.map((icon, i) => {
    const [title, text, ...tags] = t(`tm.aud.${i}`).split('|')
    return { icon, title, text, tags }
  })

export default function AudienceCards({ onStart }) {
  // Ink circle grows from where the pointer entered and is sized to just cover the far corner.
  const enter = (e) => {
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const d = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) + 4
    el.style.setProperty('--ox', `${x}px`)
    el.style.setProperty('--oy', `${y}px`)
    el.style.setProperty('--d', `${Math.ceil(d)}px`)
    el.style.setProperty('--sx', `${x}px`)
    el.style.setProperty('--sy', `${y}px`)
  }
  // Spotlight follows the pointer, batched to one write per frame.
  const raf = useRef(0)
  const move = (e) => {
    const el = e.currentTarget
    const { clientX, clientY } = e
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect()
      el.style.setProperty('--sx', `${clientX - r.left}px`)
      el.style.setProperty('--sy', `${clientY - r.top}px`)
    })
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  return (
    <section className="lp-section ts-aud" aria-label={t('tm.audience')}>
      {audience().map((a, i) => (
        <button key={a.title} type="button" className="ts-aud-card lp-reveal" style={{ '--i': i }} onPointerEnter={enter} onPointerMove={move} onClick={onStart}>
          <span className="ts-aud-top">
            <span className="ts-aud-ic"><a.icon size={22} weight="duotone" /></span>
            <span className="ts-aud-go" aria-hidden="true"><ArrowUpRight size={15} weight="bold" /></span>
          </span>
          <h3>{a.title}</h3>
          <p>{a.text}</p>
          <span className="ts-aud-tags">{a.tags.map((tag) => <span key={tag}>{tag}</span>)}</span>
        </button>
      ))}
    </section>
  )
}
