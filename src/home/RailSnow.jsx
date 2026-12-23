// Snow in the home rail: it falls gently and settles on top of the «+ Yaratiş» button and on the
// ledge above the notifications (src/home/snowEngine.js). Only to look at: the rail stays clickable.
import { useEffect, useRef } from 'react'
import { useTheme } from '../theme.js'
import { startSnow } from './snowEngine.js'
import './snow.css'

export default function RailSnow({ rail }) {
  const { snow, theme } = useTheme()
  const canvas = useRef(null)
  const darkRef = useRef(theme === 'dark')
  darkRef.current = theme === 'dark'

  useEffect(() => {
    if (!snow) return undefined
    const host = rail.current
    const cv = canvas.current
    if (!host || !cv) return undefined
    host.classList.add('snowy')
    const stop = startSnow({
      host,
      canvas: cv,
      density: 0.75,
      scale: 0.85,
      maxFlakes: 50,
      isDark: () => darkRef.current,
      surfaces: (hr) => {
        const open = !!host.closest('.rail-open')
        const out = []
        const sc = host.querySelector('.hm-rail-scroll')?.getBoundingClientRect()
        const btn = host.querySelector(open ? '.hm-new' : '.hm-new-icon')
        if (btn) {
          const r = btn.getBoundingClientRect()
          // only while the button is in view in the scrolling middle of the rail
          if (r.width > 0 && (!sc || (r.top >= sc.top - 1 && r.top < sc.bottom - 10))) {
            out.push({ key: open ? 'rail-new' : 'rail-new-icon', x: r.left - hr.left, y: r.top - hr.top, w: r.width, h: r.height, rad: 14, max: open ? 12 : 9, start: 0.45 })
          }
        }
        const bottom = host.querySelector('.hm-rail-bottom')
        if (bottom) {
          const r = bottom.getBoundingClientRect()
          const inset = open ? 14 : 10
          out.push({ key: open ? 'rail-ledge' : 'rail-ledge-c', x: r.left - hr.left + inset, y: r.top - hr.top, w: r.width - inset * 2, h: 40, rad: 12, max: open ? 13 : 9, start: 0.45 })
        }
        return out
      },
    })
    return () => {
      stop()
      host.classList.remove('snowy')
    }
  }, [snow, rail])

  if (!snow) return null
  return <canvas ref={canvas} className="rail-snow" aria-hidden="true" />
}
