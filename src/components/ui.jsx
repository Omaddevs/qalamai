import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { COLORS } from '../data.js'
import { t } from '../i18n/index.js'
import { inSnowSeason } from '../theme.js'

// In the holiday season (the snow's, 1 December – 15 January) the mascot wears a Santa hat, a scarf
// and mittens on raised stick arms — the New Year logo. Outside it the plain nib comes back by itself.
const FESTIVE = inSnowSeason()

/** Qalam mascot: glossy black pen nib with smiling eyes, ink hole and slit. */
export function QalamNib({ height = 24 }) {
  // one gradient id per nib: with a shared id, a hidden nib (display:none) leaves every other one unfilled
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const fill = `nib-fill-${uid}`
  const body = (
    <>
      <path
        d="M30 12C80 2 140 0 170 6c16 4 20 16 19 34l3 110c0 50-32 130-64 190-4 8-12 8-16 0C80 280 30 220 12 160 2 120 0 70 4 40 7 22 16 15 30 12z"
        fill={`url(#${fill})`}
        className="qn-edge"
        stroke="#5f6168"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path className="qn-glint" d="M26 72C24 44 44 24 78 20" fill="none" stroke="#fff" strokeOpacity=".32" strokeWidth="11" strokeLinecap="round" />
      <path className="qn-eyes" d="M40 152q20-24 40 0M114 142q20-24 40 0" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
      <circle className="qn-hole" cx="108" cy="230" r="9" fill="#6b6e75" />
      <path className="qn-slit" d="M111 250l6 76" stroke="#6b6e75" strokeWidth="5" strokeLinecap="round" />
    </>
  )
  const grad = (
    <linearGradient id={fill} x1="0" y1="0" x2="0.4" y2="1">
      <stop className="qn-s0" offset="0" stopColor="#2c2d31" />
      <stop className="qn-s1" offset="1" stopColor="#0b0b0d" />
    </linearGradient>
  )
  if (!FESTIVE) {
    return (
      <svg height={height} viewBox="-8 -8 216 366" className="qnib" aria-hidden="true" style={{ display: 'block', flex: 'none', overflow: 'visible' }}>
        <defs>{grad}</defs>
        {body}
      </svg>
    )
  }
  // the outfit needs a wider box; draw it 1.2× and give the extra back as negative margins, so the
  // nib keeps its size and the line it sits in keeps its height
  const red = `nib-red-${uid}`
  const fur = `nib-fur-${uid}`
  const h = typeof height === 'number' ? height * 1.2 : height
  const m = typeof height === 'number' ? -height * 0.1 : 0
  const mitten = (x, y, flip) => (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1.18 : 1.18} 1.18) rotate(-16)`}>
      <ellipse cx="22" cy="-2" rx="10" ry="15" transform="rotate(32 22 -2)" fill={`url(#${red})`} />
      <ellipse cx="0" cy="-10" rx="23" ry="28" fill={`url(#${red})`} />
      <path d="M0-24v24M-11-18l22 12M11-18l-22 12" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <rect x="-25" y="12" width="50" height="17" rx="8.5" fill={`url(#${fur})`} />
    </g>
  )
  return (
    <svg
      height={h}
      viewBox="-100 -64 400 462"
      className="qnib"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none', overflow: 'visible', margin: `${m}px 0` }}
    >
      <defs>
        {grad}
        <linearGradient id={red} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#ef3b3b" />
          <stop offset="1" stopColor="#b3141b" />
        </linearGradient>
        <linearGradient id={fur} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dfe3ea" />
        </linearGradient>
      </defs>
      {/* sparkles */}
      <path d="M-46-22l-14-18M-24-34l-2-22M-62 2l-22-4" stroke="#f5b324" strokeWidth="7" strokeLinecap="round" />
      {/* stick arms up to the mittens */}
      <path d="M40 268L-46 150M-14 194l-20-4M168 262L246 150M216 194l20-6" stroke="#7a4a2a" strokeWidth="9" strokeLinecap="round" />
      {body}
      {/* scarf: a band round the neck and two knitted tails */}
      <path d="M60 280l34 6 6 92-36 4z" fill={`url(#${red})`} />
      <path d="M98 288l32-6 16 88-34 6z" fill="#c81d24" />
      <path d="M64 350l35-3M110 346l33-6" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path
        d="M66 380l-2 14M76 380l-1 14M86 379v14M96 378l1 14M116 375l2 14M126 373l3 14M136 371l3 14"
        stroke="#c81d24"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path d="M22 242Q104 270 186 238L180 282Q108 310 42 290Z" fill={`url(#${red})`} />
      <path d="M38 262Q106 286 180 258" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="3.4" strokeDasharray="7 9" />
      {/* Santa hat: a red cone that flops right to a pom-pom, white fur brim above the eyes */}
      <path
        d="M-12 100C-12 34 44-26 114-36c54-8 100 22 122 70 5 12-8 22-18 14-14-14-22 18-20 52z"
        fill={`url(#${red})`}
      />
      <path d="M40 20C70-8 110-20 150-16" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="10" strokeLinecap="round" />
      <circle cx="236" cy="46" r="25" fill={`url(#${fur})`} />
      <rect x="-18" y="76" width="230" height="42" rx="21" transform="rotate(-4 97 97)" fill={`url(#${fur})`} />
      {mitten(-58, 138, false)}
      {mitten(258, 138, true)}
    </svg>
  )
}

/** Full brand lockup: nib mascot + italic serif "qalam" + bold sans "ai". */
export function Wordmark({ size = 22 }) {
  return (
    <span className="wordmark" style={{ fontSize: size }} aria-label="qalam ai">
      <QalamNib height={Math.round(size * 1.25)} />
      <span className="wm-qalam">qalam</span>
      <span className="wm-ai">
        ai
        {FESTIVE && (
          <svg className="wm-spark" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 13l-3 6M12 11V3M18 13l5-3" stroke="#e3262e" strokeWidth="3" strokeLinecap="round" />
          </svg>
        )}
      </span>
    </span>
  )
}

export function AppTile({ app, size = 38, iconSize, className = '' }) {
  const c = COLORS[app.color]
  const Icon = app.icon
  return (
    <span
      className={`tile ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        background: `linear-gradient(145deg, ${c.from} 0%, ${c.to} 100%)`,
      }}
    >
      <Icon size={iconSize ?? Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  )
}

/** Trigger + popover that closes on outside click / Escape. */
export function Dropdown({ button, children, align = 'left', placement = 'bottom', className = '' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Keep the open popover on screen: on a phone a button near the right edge would otherwise push it
  // past the viewport. Shift it sideways (the `translate` property, so the `pop` animation's transform
  // still runs) and cap its width; open it upwards when the room below — down to the phone tab bar —
  // is short and there is more above. `--dd-room` tells long lists how tall they may grow.
  const pop = useRef(null)
  const [side, setSide] = useState(placement)
  useLayoutEffect(() => {
    if (!open) return setSide(placement)
    const el = pop.current
    if (!el) return
    // the side is chosen once per opening: on a phone the keyboard (or a zoom) resizes the viewport,
    // and re-deciding then flips the menu up and down — the "shake"
    let chosen = null
    const fit = () => {
      const pad = 12
      const vw = document.documentElement.clientWidth
      const dock = document.querySelector('.mx-tabbar')?.getBoundingClientRect()
      const floor = dock?.height ? dock.top : window.innerHeight
      el.style.translate = ''
      el.style.maxWidth = `${vw - pad * 2}px`
      const r = el.getBoundingClientRect()
      const dx = r.right > vw - pad ? vw - pad - r.right : r.left < pad ? pad - r.left : 0
      if (dx) el.style.translate = `${Math.max(dx, pad - r.left)}px 0`
      const btn = ref.current.getBoundingClientRect()
      const below = floor - pad - btn.bottom
      const above = btn.top - pad
      const up = chosen ?? (placement === 'top' ? above >= r.height || above >= below : r.height > below && below < 240 && above > below)
      chosen = up
      setSide(up ? 'top' : 'bottom')
      el.style.setProperty('--dd-room', `${Math.round((up ? above : below) - 8)}px`)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open, placement])

  const close = () => setOpen(false)
  return (
    <div className="dd" ref={ref}>
      {button({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div ref={pop} className={`popover ${align} ${side} ${className}`} role="menu">
          {typeof children === 'function' ? children(close) : children}
        </div>
      )}
    </div>
  )
}

export function Modal({ title, onClose, children, wide = false, header, className = '' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          {header ?? <h3>{title}</h3>}
          <button className="icon-btn" onClick={onClose} aria-label={t('ui.close')}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
