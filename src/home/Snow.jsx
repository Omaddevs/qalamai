// Winter on the home hero: snow falls, settles on the composer's top edge and in a drift along the
// hero's floor, and can be played with (src/home/snowEngine.js):
//
//  • press on settled snow and drag sideways: a snowball forms and grows as it rolls;
//  • lift it and let go: it falls — onto the composer, onto another ball, or into the drift below;
//  • a smaller ball put on a bigger one becomes a snowman; double-click a ball to break it.
//
// The canvas takes no pointer events: the hero listens and only takes a press that starts on snow.
import { useEffect, useRef } from 'react'
import { t } from '../i18n/index.js'
import { useTheme } from '../theme.js'
import { startSnow } from './snowEngine.js'
import './snow.css'

export default function Snow({ root }) {
  const { snow, theme } = useTheme()
  const canvas = useRef(null)
  const darkRef = useRef(theme === 'dark')
  darkRef.current = theme === 'dark'

  useEffect(() => {
    if (!snow) return undefined
    const hero = root.current
    const cv = canvas.current
    if (!hero || !cv) return undefined
    let comp = null
    let seen = 0
    return startSnow({
      host: hero,
      canvas: cv,
      play: true,
      // on phones the whole screen already snows (PhoneSnow.jsx): the hero adds only a little
      density: hero.clientWidth < 640 ? 0.4 : 1,
      t,
      isDark: () => darkRef.current,
      surfaces: (hr) => {
        if (!comp || !comp.isConnected || ++seen % 60 === 0) comp = hero.querySelector('.hx-composer')
        const out = []
        if (comp) {
          const r = comp.getBoundingClientRect()
          out.push({ key: 'hero-composer', x: r.left - hr.left, y: r.top - hr.top, w: r.width, h: r.height, rad: Math.min(24, r.height / 2), max: 15, start: 0.3 })
        }
        // the drift along the hero's floor
        const narrow = hr.width < 640
        // in the New Year season the floor is a row of snow hills (src/santa/winterFloor.js): the snow lies on them
        const lift = hero.__snowLift
        // and keeps off the fir sprigs in its corners
        const side = lift ? Math.min(hero.__snowSide || 0, hr.width * 0.3) : 0
        out.push({ key: 'hero-floor', x: side, y: hr.height - 1, w: hr.width - side * 2, h: 60, rad: narrow ? 26 : 30, max: narrow ? 10 : lift ? 14 : 26, start: lift ? 0.3 : 0.5, ground: true, lift })
        return out
      },
    })
  }, [snow, root])

  if (!snow) return null
  return <canvas ref={canvas} className="hx-snow" aria-hidden="true" />
}
