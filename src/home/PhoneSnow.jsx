// Snow over the phone home screen (src/home/snowEngine.js): it falls over the whole screen and
// settles on the story cards, the Projects / QalamCoin cards, the «+» button and the tab bar.
// A fixed layer that takes no touches; the piles follow the page as it scrolls.
import { useEffect, useRef } from 'react'
import { useTheme } from '../theme.js'
import { startSnow } from './snowEngine.js'
import './snow.css'

const SPOTS = [
  // selector, key, max depth, corner radius
  ['.mx-story-card', 'ph-story', 7, 16],
  ['.mx-card', 'ph-card', 12, 26],
  ['.mx-tab-new', 'ph-new', 9, 14],
  ['.mx-tabbar', 'ph-tabbar', 10, 4],
]

export default function PhoneSnow() {
  const { snow, theme } = useTheme()
  const host = useRef(null)
  const canvas = useRef(null)
  const darkRef = useRef(theme === 'dark')
  darkRef.current = theme === 'dark'

  useEffect(() => {
    if (!snow) return undefined
    const el = host.current
    const cv = canvas.current
    if (!el || !cv) return undefined
    return startSnow({
      host: el,
      canvas: cv,
      follow: true,
      density: 0.8,
      scale: 0.9,
      maxFlakes: 70,
      isDark: () => darkRef.current,
      surfaces: (hr) => {
        const out = []
        for (const [sel, key, max, rad] of SPOTS) {
          document.querySelectorAll(sel).forEach((node, i) => {
            const r = node.getBoundingClientRect()
            if (r.width < 30 || r.bottom < 0 || r.top > hr.height + 40) return
            out.push({ key: `${key}${i}`, x: r.left - hr.left, y: r.top - hr.top, w: r.width, h: r.height, rad, max, start: 0.4 })
          })
        }
        return out
      },
    })
  }, [snow])

  if (!snow) return null
  return (
    <div ref={host} className="phone-snow" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  )
}
