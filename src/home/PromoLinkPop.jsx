// Someone came through a partner's link (?promo=CODE) and is now signed in: a popup offers the
// code's reward right away (once per browser session; the code also waits in «Aksiyalar»).
import { useEffect, useState } from 'react'
import { TicketPercent, X } from 'lucide-react'
import PromoCodeBox from '../components/PromoCodeBox.jsx'
import { linkedPromo } from '../promoCodes.js'
import { t } from '../i18n/index.js'
import './promos.css'

const SEEN = 'qalam.promoPop'
export const promoPopSeen = () => {
  try {
    return sessionStorage.getItem(SEEN) === '1'
  } catch {
    return true
  }
}

export default function PromoLinkPop({ onClose }) {
  const [code] = useState(linkedPromo)
  useEffect(() => {
    try {
      sessionStorage.setItem(SEEN, '1')
    } catch {
      /* ignore */
    }
    const esc = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  return (
    <div className="ak-pop-scrim" onClick={onClose}>
      <div className="ak-pop pk-pop" role="dialog" aria-modal="true" aria-labelledby="pk-pop-title" onClick={(e) => e.stopPropagation()}>
        <button className="ak-pop-x" onClick={onClose} aria-label={t('ak.close')}>
          <X size={18} />
        </button>
        <span className="pk-pop-tile" aria-hidden="true">
          <TicketPercent size={34} />
        </span>
        <span className="ak-badge lime">{t('pk.title')}</span>
        <h2 id="pk-pop-title">{t('pk.linkTitle')}</h2>
        <p>{t('pk.linkText', { code })}</p>
        <div className="pk-pop-box">
          <PromoCodeBox compact initial={code} autoCheck onDone={() => setTimeout(onClose, 2400)} />
        </div>
      </div>
    </div>
  )
}
