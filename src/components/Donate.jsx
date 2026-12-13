// «Qöllab-quvvatlaş»: the heart button in the header and the host that opens the donation dialog
// (DonateDialog.jsx, loaded on first open).
import { Suspense, useEffect, useId, useState } from 'react'
import { lazy } from '../lib/lazy.js'
import { onDonate, openDonate } from '../donate.js'
import { t } from '../i18n/index.js'
import './donate-btn.css'

const DonateDialog = lazy(() => import('./DonateDialog.jsx'))

/** A small heart in the brand lime; beats softly. */
export function DonateHeart({ size = 16 }) {
  const id = `dnh${useId().replace(/:/g, '')}`
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="dn-heart-ico">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e4ff7a" />
          <stop offset=".55" stopColor="#c6f432" />
          <stop offset="1" stopColor="#8fcf12" />
        </linearGradient>
      </defs>
      <path
        d="M12 21.2c-.3 0-.6-.1-.8-.3C6.4 16.9 2.5 13.6 2.5 9.3 2.5 6.4 4.8 4 7.6 4c1.8 0 3.4.9 4.4 2.4C13 4.9 14.6 4 16.4 4c2.8 0 5.1 2.4 5.1 5.3 0 4.3-3.9 7.6-8.7 11.6-.2.2-.5.3-.8.3z"
        fill={`url(#${id})`}
      />
      <path d="M7 7.6c-1 .4-1.8 1.4-1.9 2.6" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

/** The header pill: a beating heart and «Qöllab-quvvatlaş». `compact` keeps only the heart. */
export function DonateButton({ compact = false, className = '' }) {
  return (
    <button type="button" className={`dn-btn ${compact ? 'compact' : ''} ${className}`} onClick={openDonate} title={t('don.btnTitle')} aria-label={t('don.btnTitle')}>
      <span className="dn-btn-orb" aria-hidden="true">
        <DonateHeart size={15} />
        <i className="dn-btn-float a" />
        <i className="dn-btn-float b" />
        <i className="dn-btn-float c" />
      </span>
      {!compact && <span className="dn-btn-text">{t('don.btn')}</span>}
      <span className="dn-btn-shine" aria-hidden="true" />
    </button>
  )
}

/** Mount once per screen: opens the dialog whenever openDonate() is called. */
export function DonateHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => onDonate(() => setOpen(true)), [])
  return open ? (
    <Suspense fallback={null}>
      <DonateDialog onClose={() => setOpen(false)} />
    </Suspense>
  ) : null
}
