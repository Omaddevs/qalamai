// «Qöllab-quvvatlaş» dialog: the team's story and this month's goal on the left, three soft steps on
// the right — pick a sum, transfer it to the team's card and send the receipt, a warm thank-you — and
// the supporters' wall running along the bottom. The team checks each receipt in the admin panel.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Copy, FileText, ShieldCheck, UploadSimple, X, Cpu, Sparkle, GraduationCap } from '@phosphor-icons/react'
import { getDonateInfo, sendDonation } from '../donate.js'
import { currentUser } from '../api.js'
import { formatNumber, t } from '../i18n/index.js'
import { timeAgo } from '../store.js'
import { CoinIcon } from './Coins.jsx'
import { DonateHeart } from './Donate.jsx'
import './checkout.css'
import './donate.css'

/** 3D pictures for the ready amounts (public/donate/*.png, transparent). */
const ICONS = ['tea', 'croissant', 'lunch', 'server', 'gem']
const groups = (n) => n.replace(/(\d{4})(?=\d)/g, '$1 ')
const som = (n) => formatNumber(Math.round(Number(n) || 0))

/** Qalam's nib, hugging a lime heart: hopeful eyes while you choose, a big smile once you've helped. */
export function HeartNib({ happy = false, size = 150 }) {
  return (
    <svg className={`dn-nib ${happy ? 'happy' : ''}`} width={size} height={size * 1.22} viewBox="-30 -20 260 318" aria-hidden="true">
      <defs>
        <linearGradient id="dnNibBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3a3c42" />
          <stop offset=".5" stopColor="#141518" />
          <stop offset="1" stopColor="#050506" />
        </linearGradient>
        <radialGradient id="dnNibHeart" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#f1ffb0" />
          <stop offset=".45" stopColor="#c6f432" />
          <stop offset="1" stopColor="#7fbf0c" />
        </radialGradient>
      </defs>
      <ellipse className="dn-nib-shadow" cx="100" cy="292" rx="62" ry="7" fill="#0b0b0d" opacity=".12" />
      <g className="dn-nib-body">
        <path d="M30 12C80 2 140 0 170 6c16 4 20 16 19 34l3 110c0 50-32 100-64 128-8 6-22 6-30 0C66 250 30 210 12 160 2 120 0 70 4 40 7 22 16 15 30 12z" fill="url(#dnNibBody)" />
        <path d="M38 24c30-6 70-8 96-5" stroke="#fff" strokeOpacity=".16" strokeWidth="6" strokeLinecap="round" fill="none" />
        {happy ? (
          <g fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round">
            <path d="M44 118q18-20 36 0" />
            <path d="M116 112q18-20 36 0" />
          </g>
        ) : (
          <g className="dn-nib-eyes">
            <ellipse cx="62" cy="112" rx="17" ry="20" fill="#fff" />
            <ellipse cx="134" cy="106" rx="17" ry="20" fill="#fff" />
            <circle cx="65" cy="117" r="10" fill="#0b0b0d" />
            <circle cx="137" cy="111" r="10" fill="#0b0b0d" />
            <circle cx="69" cy="111" r="4" fill="#fff" />
            <circle cx="141" cy="105" r="4" fill="#fff" />
            <path d="M44 86q14-8 30-4M118 78q16-6 30 0" stroke="#fff" strokeOpacity=".75" strokeWidth="5" strokeLinecap="round" fill="none" />
          </g>
        )}
        <ellipse cx="40" cy="146" rx="13" ry="8" fill="#ff8fb1" opacity=".55" />
        <ellipse cx="160" cy="140" rx="13" ry="8" fill="#ff8fb1" opacity=".55" />
        {happy ? <path d="M84 142q16 18 32 0" fill="#fff" stroke="#fff" strokeWidth="4" strokeLinejoin="round" /> : <path d="M88 146q12 8 24 0" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />}
      </g>
      <g className="dn-nib-heart">
        <path
          d="M100 268c-3 0-5-1-7-3-34-29-60-52-60-82 0-21 16-37 36-37 13 0 24 7 31 17 7-10 18-17 31-17 20 0 36 16 36 37 0 30-26 53-60 82-2 2-4 3-7 3z"
          fill="url(#dnNibHeart)"
          stroke="#0b0b0d"
          strokeWidth="4"
        />
        <path d="M54 172c2-8 8-14 16-15" stroke="#fff" strokeOpacity=".85" strokeWidth="6" strokeLinecap="round" fill="none" />
        <ellipse cx="36" cy="200" rx="13" ry="16" fill="#0b0b0d" />
        <ellipse cx="164" cy="200" rx="13" ry="16" fill="#0b0b0d" />
      </g>
    </svg>
  )
}

function useCopy() {
  const [copied, setCopied] = useState(null)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return
    }
    setCopied(key)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(null), 1800)
  }
  return [copied, copy]
}

/** This month's goal: an animated bar with what came in and how many people helped. */
function Goal({ goal }) {
  const [shown, setShown] = useState(0)
  const pct = goal ? Math.min(100, (goal.raised / Math.max(1, goal.amount)) * 100) : 0
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(pct))
    return () => cancelAnimationFrame(id)
  }, [pct])
  if (!goal) return <div className="dn-goal sk" />
  const left = Math.max(0, goal.amount - goal.raised)
  return (
    <div className="dn-goal">
      <div className="dn-goal-top">
        <span>{t('don.goal')}</span>
        <b>{Math.round(pct)}%</b>
      </div>
      <div className="dn-goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <span style={{ width: `${Math.max(shown, pct > 0 ? 3 : 0)}%` }} />
      </div>
      <div className="dn-goal-foot">
        <span>
          <b>{som(goal.raised)}</b> / {som(goal.amount)} {t('don.som')}
        </span>
        <span>{t('don.helped', { n: som(goal.supporters) })}</span>
      </div>
      <p className="dn-goal-left">{left > 0 ? t('don.goalLeft', { left: som(left) }) : t('don.goalDone')}</p>
    </div>
  )
}

/** The supporters' wall: a slow, endless ribbon of names and kind words. */
function Wall({ wall }) {
  if (!wall) return null
  if (!wall.length) return <p className="dn-wall-empty">{t('don.wallEmpty')}</p>
  const row = wall.map((w) => (
    <span className="dn-wall-chip" key={w.id}>
      <span className="dn-wall-ava">{(w.name || t('don.anon')).trim().charAt(0).toUpperCase()}</span>
      <span className="dn-wall-text">
        <b>{w.name || t('don.anon')}</b>
        <small>
          {som(w.amount)} {t('don.som')} · {timeAgo(new Date(w.at).getTime())}
        </small>
      </span>
      {w.message && <q>{w.message}</q>}
    </span>
  ))
  const loop = wall.length > 2
  return (
    <div className={`dn-wall ${loop ? 'loop' : ''}`} style={{ '--dn-wall-s': `${Math.max(24, wall.length * 7)}s` }}>
      <div className="dn-wall-track">
        {row}
        {loop && <span aria-hidden="true" className="dn-wall-dup">{row}</span>}
      </div>
    </div>
  )
}

function Dropzone({ file, onFile, maxMb }) {
  const input = useRef(null)
  const [drag, setDrag] = useState(false)
  const preview = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])
  return (
    <div
      className={`dn-drop ${drag ? 'drag' : ''} ${file ? 'has' : ''}`}
      onClick={() => input.current?.click()}
      onDragOver={(e) => (e.preventDefault(), setDrag(true))}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0])
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
    >
      <input ref={input} type="file" accept="image/*,application/pdf" hidden onChange={(e) => (e.target.files[0] && onFile(e.target.files[0]), (e.target.value = ''))} />
      {file ? (
        <>
          <span className="dn-drop-thumb">{preview ? <img src={preview} alt="" /> : <FileText size={24} />}</span>
          <span className="dn-drop-text">
            <b>{file.name}</b>
            <small>{t('don.change')}</small>
          </span>
          <span className="dn-drop-ok">
            <Check size={16} weight="bold" />
          </span>
        </>
      ) : (
        <>
          <span className="dn-drop-ic">
            <UploadSimple size={20} weight="bold" />
          </span>
          <span className="dn-drop-text">
            <b>{t('don.drop')}</b>
            <small>{t('don.dropSub', { mb: maxMb })}</small>
          </span>
        </>
      )}
    </div>
  )
}

/** Hearts and lime confetti raining down on the thank-you screen. */
function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.9,
        dur: 2.2 + Math.random() * 1.6,
        rot: Math.random() * 360,
        kind: i % 4 === 0 ? 'heart' : i % 3 === 0 ? 'dot' : 'bar',
        color: ['#c6f432', '#0b0b0d', '#9be01a', '#ff8fb1', '#e4ff7a'][i % 5],
      })),
    [],
  )
  return (
    <div className="dn-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} className={b.kind} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, '--r': `${b.rot}deg`, '--c': b.color }} />
      ))}
    </div>
  )
}

export default function DonateDialog({ onClose }) {
  const me = currentUser()
  const [info, setInfo] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [step, setStep] = useState('pick') // pick → pay → thanks
  const [amount, setAmount] = useState(15_000)
  const [custom, setCustom] = useState('')
  const [name, setName] = useState(me && !me.isGuest ? (me.name ?? '').slice(0, 40) : '')
  const [message, setMessage] = useState('')
  const [isPublic, setPublic] = useState(true)
  const [method, setMethod] = useState(null)
  const [file, setFile] = useState(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [copied, copy] = useCopy()
  const dialog = useRef(null)

  useEffect(() => {
    let live = true
    getDonateInfo().then(
      (r) => {
        if (!live) return
        setInfo(r)
        setMethod((m) => m ?? r.methods[0]?.id ?? null)
      },
      (e) => live && setLoadError(e.message),
    )
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  const presets = info?.presets ?? [5_000, 15_000, 30_000, 50_000, 100_000]
  const min = info?.min ?? 1_000
  const max = info?.max ?? 50_000_000
  const customSum = Number(custom.replace(/\D/g, '')) || 0
  const sum = custom ? customSum : amount
  const sumOk = sum >= min && sum <= max
  const card = info?.methods.find((m) => m.id === method) ?? info?.methods[0] ?? null

  const toPay = () => {
    if (!sumOk) return setError(t('don.minErr', { min: som(min) }))
    setError(null)
    setStep('pay')
  }

  const send = async () => {
    if (!file) return setError(t('don.needReceipt'))
    setSending(true)
    setError(null)
    try {
      await sendDonation({ amount: sum, method: card.id, name, message, isPublic, receipt: file })
      setStep('thanks')
    } catch (e) {
      setError(e.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="dn-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dn-modal step-${step}`} role="dialog" aria-modal="true" aria-label={t('don.title')} tabIndex={-1} ref={dialog}>
        <button type="button" className="dn-close" onClick={onClose} aria-label={t('ui.close')}>
          <X size={18} weight="bold" />
        </button>

        {/* ── the story ── */}
        <aside className="dn-story">
          <div className="dn-story-glow" aria-hidden="true" />
          <div className="dn-mascot">
            <HeartNib happy={step === 'thanks'} size={118} />
            <span className="dn-rise r1" aria-hidden="true"><DonateHeart size={16} /></span>
            <span className="dn-rise r2" aria-hidden="true"><DonateHeart size={12} /></span>
            <span className="dn-rise r3" aria-hidden="true"><DonateHeart size={20} /></span>
          </div>
          <span className="dn-kicker">{t('don.kicker')}</span>
          <h2 className="dn-title">{t('don.title')}</h2>
          <p className="dn-text">{t('don.story')}</p>
          <Goal goal={info?.goal} />
          <ul className="dn-for">
            <li>
              <Cpu size={16} weight="duotone" /> {t('don.for.0')}
            </li>
            <li>
              <Sparkle size={16} weight="duotone" /> {t('don.for.1')}
            </li>
            <li>
              <GraduationCap size={16} weight="duotone" /> {t('don.for.2')}
            </li>
          </ul>
        </aside>

        {/* ── the steps ── */}
        <section className="dn-main">
          {loadError ? (
            <div className="dn-state">
              <p>{loadError}</p>
            </div>
          ) : info && !info.enabled ? (
            <div className="dn-state">
              <p>{t('don.off')}</p>
            </div>
          ) : step === 'pick' ? (
            <div className="dn-step" key="pick">
              <div className="dn-steps" aria-hidden="true">
                <i className="on" />
                <i />
                <i />
              </div>
              <h3 className="dn-h">{t('don.pick')}</h3>
              <div className="dn-amounts">
                {presets.map((v, i) => (
                  <button
                    type="button"
                    key={v}
                    className={`dn-amount ${!custom && amount === v ? 'on' : ''} ${i === 2 ? 'loved' : ''}`}
                    onClick={() => {
                      setAmount(v)
                      setCustom('')
                      setError(null)
                    }}
                  >
                    {i === 2 && <span className="dn-amount-tag">{t('don.loved')}</span>}
                    {ICONS[i] ? (
                      <img className="dn-amount-ic" src={`/donate/${ICONS[i]}.png`} alt="" width="44" height="44" loading="lazy" decoding="async" draggable="false" />
                    ) : (
                      <span className="dn-amount-emoji" aria-hidden="true">💚</span>
                    )}
                    <b>
                      {som(v)} <small>{t('don.som')}</small>
                    </b>
                    <span className="dn-amount-what">{t(`don.preset.${i}`)}</span>
                  </button>
                ))}
                <label className={`dn-amount custom ${custom ? 'on' : ''}`}>
                  <img className="dn-amount-ic" src="/donate/wallet.png" alt="" width="44" height="44" loading="lazy" decoding="async" draggable="false" />
                  <span className="dn-custom-row">
                    <input
                      inputMode="numeric"
                      placeholder={t('don.custom')}
                      value={custom}
                      onChange={(e) => {
                        const d = e.target.value.replace(/\D/g, '').slice(0, 8)
                        setCustom(d ? som(d) : '')
                        setError(null)
                      }}
                    />
                    <small>{t('don.som')}</small>
                  </span>
                  <span className="dn-amount-what">{t('don.customHint', { min: som(min) })}</span>
                </label>
              </div>

              <div className="dn-fields">
                <label className="dn-field">
                  <span>{t('don.name')}</span>
                  <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={t('don.namePh')} />
                </label>
                <label className="dn-field">
                  <span>{t('don.message')}</span>
                  <input value={message} maxLength={200} onChange={(e) => setMessage(e.target.value)} placeholder={t('don.messagePh')} />
                </label>
              </div>
              <label className="dn-switch">
                <input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} />
                <span className="dn-switch-ui" aria-hidden="true" />
                {t('don.public')}
              </label>

              {error && <p className="dn-error">{error}</p>}
              <button type="button" className="dn-cta" onClick={toPay} disabled={!info}>
                <DonateHeart size={18} />
                {sumOk ? t('don.next', { sum: som(sum) }) : t('don.nextEmpty')}
                <ArrowRight size={18} weight="bold" />
              </button>
              <p className="dn-safe">
                <ShieldCheck size={14} weight="duotone" /> {t('don.safe')}
              </p>
            </div>
          ) : step === 'pay' ? (
            <div className="dn-step" key="pay">
              <div className="dn-steps" aria-hidden="true">
                <i className="done" />
                <i className="on" />
                <i />
              </div>
              <button type="button" className="dn-back" onClick={() => (setStep('pick'), setError(null))}>
                <ArrowLeft size={15} weight="bold" /> {t('don.back')}
              </button>
              <h3 className="dn-h">{t('don.payTitle', { sum: som(sum) })}</h3>
              <p className="dn-sub">{t('don.payHint')}</p>

              {info.methods.length > 1 && (
                <div className="dn-methods" role="tablist">
                  {info.methods.map((m) => (
                    <button type="button" role="tab" aria-selected={m.id === card?.id} key={m.id} className={m.id === card?.id ? 'on' : ''} onClick={() => setMethod(m.id)}>
                      {m.id.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}

              {card ? (
                <div className={`ck-card m-${card.id} dn-card`}>
                  <span className="ck-card-shine" aria-hidden="true" />
                  <div className="ck-card-top">
                    <span className="ck-card-chip" aria-hidden="true" />
                    <span className="ck-card-brand">{card.id.toUpperCase()}</span>
                  </div>
                  <button type="button" className="ck-card-number" onClick={() => copy('num', card.number)} title={t('pay.copy')}>
                    {groups(card.number)}
                    <span className="ck-card-copy">{copied === 'num' ? <Check size={16} /> : <Copy size={16} />}</span>
                  </button>
                  <div className="ck-card-foot">
                    <span>
                      <small>{t('pay.holder')}</small>
                      {card.holder || '—'}
                    </span>
                    <span className="ck-card-logo" aria-hidden="true">
                      <CoinIcon size={26} />
                    </span>
                  </div>
                </div>
              ) : (
                <p className="dn-state small">{t('don.noCards')}</p>
              )}

              <div className="dn-sum">
                <span>
                  <small>{t('don.sumLabel')}</small>
                  <b>
                    {som(sum)} {t('don.som')}
                  </b>
                </span>
                <button type="button" onClick={() => copy('sum', String(sum))}>
                  {copied === 'sum' ? <Check size={15} weight="bold" /> : <Copy size={15} />} {copied === 'sum' ? t('pay.copied') : t('pay.copy')}
                </button>
              </div>

              <Dropzone file={file} onFile={(f) => (setFile(f), setError(null))} maxMb={info.receiptMaxMb} />

              {error && <p className="dn-error">{error}</p>}
              <button type="button" className="dn-cta" onClick={send} disabled={sending || !card}>
                {sending ? <span className="dn-spin" aria-hidden="true" /> : <DonateHeart size={18} />}
                {sending ? t('don.sending') : t('don.send')}
              </button>
              <p className="dn-safe">
                <ShieldCheck size={14} weight="duotone" /> {t('don.checked')}
              </p>
            </div>
          ) : (
            <div className="dn-step dn-thanks" key="thanks">
              <Confetti />
              <div className="dn-steps" aria-hidden="true">
                <i className="done" />
                <i className="done" />
                <i className="on" />
              </div>
              <div className="dn-thanks-badge">
                <DonateHeart size={34} />
              </div>
              <h3 className="dn-h big">{name.trim() ? t('don.thanksTitle', { name: name.trim() }) : t('don.thanksTitleAnon')}</h3>
              <p className="dn-sub">{isPublic ? t('don.thanksText') : t('don.thanksTextPrivate')}</p>
              <div className="dn-thanks-card">
                <span>
                  {som(sum)} {t('don.som')}
                </span>
                <small>{t('don.thanksPending')}</small>
              </div>
              <button type="button" className="dn-cta" onClick={onClose}>
                {t('don.close')}
              </button>
            </div>
          )}
        </section>

        {/* ── the supporters' wall ── */}
        <footer className="dn-foot">
          <span className="dn-foot-title">
            <DonateHeart size={14} /> {t('don.wall')}
            {info?.supporters > 0 && <em>{som(info.supporters)}</em>}
          </span>
          <Wall wall={info?.wall} />
        </footer>
      </div>
    </div>
  )
}
