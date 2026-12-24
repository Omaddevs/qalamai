// New Year ornaments hanging from the top edge of the home hero: grab one and pull, flick it, tap it
// to ring it (src/santa/ornaments.js). They come and go with the snow switch.
import { useEffect, useRef } from 'react'
import { useTheme } from '../theme.js'
import { santaMuted } from './prefs.js'
import { startOrnaments } from './ornaments.js'
import './ornaments.css'

const PAD = { x: 60, top: 150 }

export default function Ornaments({ root }) {
  const { snow, theme } = useTheme()
  const canvas = useRef(null)
  const darkRef = useRef(theme === 'dark')
  darkRef.current = theme === 'dark'

  useEffect(() => {
    const host = root.current
    const cv = canvas.current
    if (!snow || !host || !cv) return undefined
    return startOrnaments({ host, canvas: cv, pad: PAD, muted: santaMuted, isDark: () => darkRef.current })
  }, [snow, root])

  if (!snow) return null
  return <canvas ref={canvas} className="orn-canvas" style={{ left: -PAD.x, top: -PAD.top }} aria-hidden="true" />
}
