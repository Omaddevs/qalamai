// The gift box Qorbobo drops: a drawn SVG, lid and box apart so the lid can fly off when opened.
//   kind 'ny'     red box, gold ribbon (Yangi yil sovğasi)
//   kind 'friday' black box, lime ribbon (Juma sovğasi, brand colours)
import { useId } from 'react'

const SKINS = {
  ny: { a: '#ff4b5c', b: '#c4142b', c: '#8a0b1c', r1: '#fff1b8', r2: '#f5c84c', r3: '#b9851a' },
  friday: { a: '#3a3d46', b: '#17181d', c: '#060608', r1: '#ecff9e', r2: '#c6f432', r3: '#7fa514' },
}

export default function GiftBox({ kind = 'ny', size = 120, className = '' }) {
  const id = useId().replace(/:/g, '')
  const s = SKINS[kind] ?? SKINS.ny
  return (
    <svg className={`sg-box ${className}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={s.a} />
          <stop offset=".55" stopColor={s.b} />
          <stop offset="1" stopColor={s.c} />
        </linearGradient>
        <linearGradient id={`l${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={s.a} />
          <stop offset="1" stopColor={s.b} />
        </linearGradient>
        <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={s.r3} />
          <stop offset=".35" stopColor={s.r1} />
          <stop offset=".6" stopColor={s.r2} />
          <stop offset="1" stopColor={s.r3} />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <rect x="18" y="52" width="84" height="58" rx="6" />
        </clipPath>
      </defs>
      {/* shadow */}
      <ellipse cx="60" cy="113" rx="40" ry="5" fill="#000" opacity=".22" className="sg-box-shadow" />
      {/* box */}
      <g className="sg-box-body">
        <rect x="18" y="52" width="84" height="58" rx="6" fill={`url(#b${id})`} />
        <rect x="18" y="52" width="84" height="8" fill="#000" opacity=".18" />
        <rect x="52" y="52" width="16" height="58" fill={`url(#r${id})`} />
        {/* dots on the paper */}
        <g fill="#fff" opacity=".16">
          <circle cx="30" cy="70" r="2.4" /><circle cx="42" cy="92" r="2" /><circle cx="84" cy="74" r="2.2" /><circle cx="92" cy="98" r="2.6" /><circle cx="33" cy="102" r="1.6" /><circle cx="78" cy="96" r="1.5" />
        </g>
        <g clipPath={`url(#c${id})`}>
          <rect className="sg-box-shine" x="-40" y="40" width="34" height="90" fill={`url(#s${id})`} transform="skewX(-18)" />
        </g>
      </g>
      {/* lid */}
      <g className="sg-box-lid">
        <rect x="12" y="38" width="96" height="18" rx="5" fill={`url(#l${id})`} />
        <rect x="12" y="50" width="96" height="6" rx="3" fill="#000" opacity=".16" />
        <rect x="51" y="38" width="18" height="18" fill={`url(#r${id})`} />
        {/* bow */}
        <path d="M60 38 C 44 18, 22 22, 30 34 C 34 40, 50 40, 60 38 Z" fill={`url(#r${id})`} />
        <path d="M60 38 C 76 18, 98 22, 90 34 C 86 40, 70 40, 60 38 Z" fill={`url(#r${id})`} />
        <path d="M60 38 C 50 30, 38 28, 36 32" stroke={s.r3} strokeWidth="1.6" fill="none" opacity=".6" />
        <path d="M60 38 C 70 30, 82 28, 84 32" stroke={s.r3} strokeWidth="1.6" fill="none" opacity=".6" />
        <path d="M57 38 L 48 52 L 54 50 L 56 56 L 60 40 Z" fill={s.r2} />
        <path d="M63 38 L 72 52 L 66 50 L 64 56 L 60 40 Z" fill={s.r2} />
        <circle cx="60" cy="37" r="6" fill={s.r2} />
        <circle cx="58" cy="35" r="2" fill="#fff" opacity=".7" />
      </g>
    </svg>
  )
}
