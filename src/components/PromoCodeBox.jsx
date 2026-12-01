// A promo code box: type a code → see what it gives → pick ONE reward (coins now, or a discount on
// coin purchases) → done. `compact` is the checkout's small version; the full one sits on the
// «Aksiyalar» page. An account that already used a code sees its reward instead of the box.
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Loader2, Percent, Sparkles, TicketPercent, X } from 'lucide-react'
import { CoinIcon } from './Coins.jsx'
import { checkPromo, linkedPromo, normCode, redeemPromo, useMyPromo } from '../promoCodes.js'
import { t } from '../i18n/index.js'
import './promocode.css'

const ERRORS = {
  PROMO_NOT_FOUND: 'pk.err.notFound',
  PROMO_USED_UP: 'pk.err.usedUp',
  PROMO_EXPIRED: 'pk.err.expired',
  PROMO_PAUSED: 'pk.err.paused',
  PROMO_ALREADY: 'pk.err.already',
  REGISTER_REQUIRED: 'pk.err.register',
}
const errText = (err) => t(ERRORS[err?.code] ?? 'pk.err.generic')

/** What the account already got from its code. */
export function PromoActive({ mine, compact = false }) {
  const disc = mine.choice === 'discount'
  return (
    <div className={`pk-active ${compact ? 'compact' : ''} ${disc && !mine.discountAvailable ? 'spent' : ''}`}>
      <span className="pk-active-ic">{disc ? <Percent size={compact ? 14 : 18} strokeWidth={2.6} /> : <CoinIcon size={compact ? 16 : 20} />}</span>
      <span className="pk-active-text">
        <b>{t('pk.active', { code: mine.code })}</b>
        <small>
          {disc
            ? mine.discountAvailable
              ? t(mine.discountRepeat ? 'pk.activeDiscEvery' : 'pk.activeDisc', { n: mine.discount })
              : t('pk.activeUsed', { n: mine.discount })
            : t('pk.activeCoins', { n: mine.coins })}
        </small>
      </span>
    </div>
  )
}

export default function PromoCodeBox({ compact = false, initial = '', onDone, autoCheck = false }) {
  const mine = useMyPromo()
  const [code, setCode] = useState(() => initial || linkedPromo() || '')
  const [promo, setPromo] = useState(null) // what the checked code gives
  const [choice, setChoice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const input = useRef(null)

  const check = async (e) => {
    e?.preventDefault()
    if (!normCode(code) || busy) return
    setBusy(true)
    setError(null)
    try {
      const p = await checkPromo(code)
      setPromo(p)
      // one reward on offer: it is the choice
      setChoice(p.coins && !p.discount ? 'coins' : p.discount && !p.coins ? 'discount' : null)
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  // a code from a partner's link is checked at once
  useEffect(() => {
    if (autoCheck && code && mine === null) check()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCheck, mine])

  const redeem = async () => {
    if (!choice || busy) return
    setBusy(true)
    setError(null)
    try {
      const r = await redeemPromo(promo.code, choice)
      setDone(r.mine)
      onDone?.(r.mine)
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setPromo(null)
    setChoice(null)
    setError(null)
    setTimeout(() => input.current?.focus(), 0)
  }

  if (done)
    return (
      <div className={`pk pk-done ${compact ? 'compact' : ''}`} role="status">
        <span className="pk-burst" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} style={{ '--i': i }} />
          ))}
        </span>
        <span className="pk-done-ic">
          <Check size={compact ? 18 : 24} strokeWidth={3} />
        </span>
        <b>{done.choice === 'coins' ? t('pk.doneCoins', { n: done.coins }) : t('pk.doneDisc', { n: done.discount })}</b>
        <p>{done.choice === 'coins' ? t('pk.doneCoinsText') : t('pk.doneDiscText')}</p>
      </div>
    )

  if (mine) return <PromoActive mine={mine} compact={compact} />
  if (mine === undefined && !compact) return <div className="pk pk-sk" aria-hidden="true" />

  return (
    <div className={`pk ${compact ? 'compact' : ''}`}>
      {!compact && (
        <div className="pk-head">
          <span className="pk-head-ic">
            <TicketPercent size={22} />
          </span>
          <div>
            <h3>{t('pk.title')}</h3>
            <p>{t('pk.sub')}</p>
          </div>
        </div>
      )}

      {!promo ? (
        <form className="pk-field" onSubmit={check}>
          <span className="pk-field-ic" aria-hidden="true">
            <TicketPercent size={18} />
          </span>
          <input
            ref={input}
            value={code}
            onChange={(e) => (setCode(e.target.value.toUpperCase()), setError(null))}
            placeholder={t('pk.ph')}
            aria-label={t('pk.ph')}
            maxLength={24}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="pk-apply" disabled={!normCode(code) || busy}>
            {busy ? <Loader2 size={16} className="pk-spin" /> : t('pk.apply')}
          </button>
        </form>
      ) : (
        <div className="pk-choose">
          <div className="pk-ticket">
            <span className="pk-ticket-code">{promo.code}</span>
            <button type="button" className="pk-ticket-x" onClick={reset} aria-label={t('pk.change')} title={t('pk.change')}>
              <X size={14} />
            </button>
          </div>
          <p className="pk-pick">{promo.coins && promo.discount ? t('pk.pick') : t('pk.pickOne')}</p>
          <div className={`pk-options ${promo.coins && promo.discount ? 'two' : ''}`} role="radiogroup">
            {promo.coins > 0 && (
              <button type="button" role="radio" aria-checked={choice === 'coins'} className={`pk-opt coins ${choice === 'coins' ? 'on' : ''}`} onClick={() => setChoice('coins')}>
                <span className="pk-opt-check">
                  <Check size={12} strokeWidth={3} />
                </span>
                <span className="pk-opt-big">
                  <CoinIcon size={compact ? 22 : 30} /> +{promo.coins}
                </span>
                <span className="pk-opt-title">{t('pk.coinsTitle')}</span>
                <small>{t('pk.coinsText')}</small>
              </button>
            )}
            {promo.coins > 0 && promo.discount > 0 && <span className="pk-or">{t('pk.or')}</span>}
            {promo.discount > 0 && (
              <button type="button" role="radio" aria-checked={choice === 'discount'} className={`pk-opt disc ${choice === 'discount' ? 'on' : ''}`} onClick={() => setChoice('discount')}>
                <span className="pk-opt-check">
                  <Check size={12} strokeWidth={3} />
                </span>
                <span className="pk-opt-big">−{promo.discount}%</span>
                <span className="pk-opt-title">{t('pk.discTitle')}</span>
                <small>{t(promo.discountRepeat ? 'pk.discEvery' : 'pk.discOnce')}</small>
              </button>
            )}
          </div>
          <button type="button" className="pk-go" disabled={!choice || busy} onClick={redeem}>
            {busy ? <Loader2 size={17} className="pk-spin" /> : <Sparkles size={17} />}
            {t('pk.confirm')}
            {!busy && <ArrowRight size={17} />}
          </button>
        </div>
      )}
      {error && <p className="pk-error" role="alert">{error}</p>}
    </div>
  )
}
