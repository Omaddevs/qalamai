// Snow hills, snowy fir sprigs and berries along the bottom of the home hero in the snow season
// (src/santa/winterFloor.js). They come and go with the snow switch.
import { useEffect, useRef } from 'react'
import { useTheme } from '../theme.js'
import { startWinterFloor } from './winterFloor.js'
import './winterFloor.css'

// the phone hero is a night scene even in the light theme
const nightHero = () => window.matchMedia('(max-width: 640px)').matches

export default function WinterFloor({ root }) {
  const { snow, theme } = useTheme()
  const canvas = useRef(null)
  const dark = theme === 'dark'

  useEffect(() => {
    const host = root.current
    const cv = canvas.current
    if (!snow || !host || !cv) return undefined
    host.classList.add('winter')
    const stop = startWinterFloor({ host, canvas: cv, isDark: () => dark || nightHero() })
    return () => {
      stop()
      host.classList.remove('winter')
    }
  }, [snow, root, dark])

  if (!snow) return null
  return <canvas ref={canvas} className="winter-floor" aria-hidden="true" />
}
