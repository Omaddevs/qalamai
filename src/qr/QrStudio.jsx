// QR code generator: a link (or text, Wi‑Fi, phone, e-mail) → a designed QR code with the
// QalamAI mark in the middle, previewed live in every design and downloaded as PNG, SVG, JPG or PDF.
// Everything is drawn in the browser. Removing the mark or putting your own logo there costs
// COIN_COSTS['qr-logo'] once per link (the fixed ref makes paying again free).
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, X, DownloadSimple, LinkSimple, TextT, WifiHigh, Phone, EnvelopeSimple, UploadSimple, CheckCircle,
  WarningCircle, Sparkle, LockSimple, ArrowCounterClockwise, Coins, SealCheck,
} from '@phosphor-icons/react'
import { DESIGNS, DOT_STYLES, EYE_STYLES, FRAMES, PUPIL_STYLES, rasterize, renderQr, solidOf } from './render.js'
import { costOf, spendCoins } from '../coins.js'
import { ToolIcon } from '../files/parts.jsx'
import { t } from '../i18n/index.js'
import './qr.css'

const TYPES = [
  { id: 'url', icon: LinkSimple },
  { id: 'text', icon: TextT },
  { id: 'wifi', icon: WifiHigh },
  { id: 'phone', icon: Phone },
  { id: 'email', icon: EnvelopeSimple },
]
const FORMATS = ['png', 'svg', 'jpg', 'pdf']
const SIZES = [1024, 2048, 4096]
const SAMPLE = 'https://qalamai.uz'
const PAID_KEY = 'qalam:qr-paid'

/** What the code holds, from the form. Empty string when there is nothing to encode yet. */
function payload(type, v) {
  const wifiEsc = (s) => s.replace(/([\\;,:"])/g, '\\$1')
  switch (type) {
    case 'url': {
      const s = v.url.trim()
      if (!s) return ''
      return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
    }
    case 'text':
      return v.text.trim()
    case 'wifi':
      return v.ssid.trim() ? `WIFI:T:${v.enc === 'nopass' ? 'nopass' : v.enc};S:${wifiEsc(v.ssid.trim())};${v.enc === 'nopass' ? '' : `P:${wifiEsc(v.pass)};`};` : ''
    case 'phone': {
      const s = v.phone.replace(/[^\d+]/g, '')
      return s ? `tel:${s}` : ''
    }
    case 'email':
      return v.email.trim() ? `mailto:${v.email.trim()}${v.subject.trim() ? `?subject=${encodeURIComponent(v.subject.trim())}` : ''}` : ''
    default:
      return ''
  }
}

/** Short stable hash for the payment ref (one payment per link). */
function hash(s) {
  let h1 = 0x811c9dc5, h2 = 0x1505
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = (Math.imul(h2, 33) + c) | 0
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)
}

const paidSet = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(PAID_KEY) || '[]'))
  } catch {
    return new Set()
  }
}

const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

function save(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/** Shrinks a picked logo to a 512 px PNG data URL so the SVG stays light. */
function readLogo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.naturalWidth * k))
      c.height = Math.max(1, Math.round(img.naturalHeight * k))
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('logo'))
    }
    img.src = url
  })
}

/** Reads the drawn code back with the browser's own scanner, where there is one. */
async function scanCheck(svg, width, height, expected) {
  if (typeof window.BarcodeDetector === 'undefined') return null
  try {
    const blob = await rasterize(svg, { px: 720, width, height })
    const bmp = await createImageBitmap(blob)
    const found = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp)
    return found.some((b) => b.rawValue === expected)
  } catch {
    return null
  }
}

function Swatch({ label, value, onChange }) {
  return (
    <label className="qr-swatch">
      <span style={{ background: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
      <small>{label}</small>
    </label>
  )
}

export default function QrStudio({ notify, onClose }) {
  const [type, setType] = useState('url')
  const [form, setForm] = useState({ url: '', text: '', ssid: '', pass: '', enc: 'WPA', phone: '', email: '', subject: '' })
  const [designId, setDesignId] = useState('qalam')
  const [custom, setCustom] = useState({}) // the user's changes on top of the design
  const [caption, setCaption] = useState(() => t('qr.captionDefault'))
  const [logoMode, setLogoMode] = useState('qalam') // qalam | own | none
  const [ownLogo, setOwnLogo] = useState(null)
  const [format, setFormat] = useState('png')
  const [px, setPx] = useState(2048)
  const [busy, setBusy] = useState(false)
  const [paid, setPaid] = useState(paidSet)
  const [scan, setScan] = useState(null) // true · false · null (unknown)
  const [typed, setTyped] = useState('')
  const logoPicker = useRef(null)
  const firstField = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    firstField.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  // what to encode, settled a moment after typing stops
  const text = payload(type, form)
  useEffect(() => {
    const id = setTimeout(() => setTyped(text), 140)
    return () => clearTimeout(id)
  }, [text])
  const shown = typed || SAMPLE
  const empty = !typed

  const base = DESIGNS.find((d) => d.id === designId) ?? DESIGNS[0]
  const design = { ...base, ...custom }
  const logo = logoMode === 'qalam' ? 'qalam' : logoMode === 'none' ? 'none' : ownLogo ?? 'qalam'

  const main = useMemo(() => {
    try {
      return renderQr(shown, { ...design, logo, caption })
    } catch {
      return null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, JSON.stringify(design), logo, caption])

  // the gallery: every design with the same link, the user's logo choice and caption
  const gallery = useMemo(
    () =>
      DESIGNS.map((d) => {
        try {
          return { id: d.id, url: svgUrl(renderQr(shown, { ...d, logo, caption }).svg) }
        } catch {
          return { id: d.id, url: null }
        }
      }),
    [shown, logo, caption],
  )

  useEffect(() => {
    if (!main || empty) return setScan(null)
    let live = true
    setScan(null)
    const id = setTimeout(() => scanCheck(main.svg, main.width, main.height, shown).then((ok) => live && setScan(ok)), 350)
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [main, shown, empty])

  const cost = costOf('qr-logo')
  const ref = `qr-${hash(typed)}`
  const needsPay = logoMode !== 'qalam' && !paid.has(ref)

  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const pickDesign = (id) => {
    setDesignId(id)
    setCustom({})
  }

  async function pickLogo(file) {
    if (!file) return
    if (!file.type.startsWith('image/')) return notify(t('qr.badLogo'))
    try {
      setOwnLogo(await readLogo(file))
      setLogoMode('own')
    } catch {
      notify(t('qr.badLogo'))
    }
  }

  async function download() {
    if (empty) {
      notify(t('qr.empty'))
      firstField.current?.focus()
      return
    }
    if (!main) return notify(t('qr.tooLong'))
    setBusy(true)
    try {
      if (needsPay) {
        const res = await spendCoins('qr-logo', { ref, topic: typed })
        if (!res) return // not enough coins: the coin shop is open
        const next = new Set(paid).add(ref)
        setPaid(next)
        localStorage.setItem(PAID_KEY, JSON.stringify([...next].slice(-200)))
        notify(t('qr.paid', { n: res.cost }))
      }
      const name = `qalamai-qr-${designId}`
      const dims = { width: main.width, height: main.height }
      if (format === 'svg') {
        save(new Blob([main.svg], { type: 'image/svg+xml' }), `${name}.svg`)
      } else if (format === 'pdf') {
        const png = await rasterize(main.svg, { px: 3000, ...dims })
        const { PDFDocument } = await import('pdf-lib')
        const doc = await PDFDocument.create()
        const img = await doc.embedPng(await png.arrayBuffer())
        // 10 cm wide on paper, the image fills the page
        const w = 283.46
        const h = (w * main.height) / main.width
        doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h })
        doc.setTitle('QR · QalamAI')
        doc.setProducer('QalamAI')
        save(new Blob([await doc.save()], { type: 'application/pdf' }), `${name}.pdf`)
      } else {
        const jpg = format === 'jpg'
        save(await rasterize(main.svg, { px, type: jpg ? 'image/jpeg' : 'image/png', ...dims }), `${name}.${format}`)
      }
      notify(t('qr.saved'))
    } catch (err) {
      notify(err?.message || t('qr.failed'))
    } finally {
      setBusy(false)
    }
  }

  const fgSolid = solidOf(design.fg)
  const bgSolid = solidOf(design.bg)
  const eyeSolid = solidOf(design.eyeColor ?? design.fg)
  const shapeName = (s) => t(`qr.shape.${s}`)

  return (
    <div className="tw-overlay" role="dialog" aria-modal="true" aria-label={t('qr.title')}>
      <div className="tw qr">
        <header className="tw-head">
          <button className="fs-btn ghost" onClick={onClose}>
            <ArrowLeft size={16} weight="bold" /> {t('tw.back')}
          </button>
          <div className="tw-title">
            <ToolIcon id="qr-code" size={40} />
            <div>
              <h3>
                {t('qr.title')}
                <span className="fs-tag">{t('fs.tagNew')}</span>
              </h3>
              <p>{t('qr.lead', { n: DESIGNS.length })}</p>
            </div>
          </div>
          <button className="fs-ibtn" onClick={onClose} aria-label={t('ui.close')}>
            <X size={18} />
          </button>
        </header>

        <div className="qr-body">
          {/* ── left: what to encode ── */}
          <section className="qr-col qr-input">
            <h4>{t('qr.content')}</h4>
            <div className="qr-types" role="tablist">
              {TYPES.map(({ id, icon: Icon }) => (
                <button key={id} role="tab" aria-selected={type === id} className={type === id ? 'on' : ''} onClick={() => setType(id)}>
                  <Icon size={18} weight={type === id ? 'fill' : 'regular'} />
                  <span>{t(`qr.type.${id}`)}</span>
                </button>
              ))}
            </div>

            {type === 'url' && (
              <label className="qr-field big">
                <LinkSimple size={18} weight="bold" />
                <input ref={firstField} className="of-input" inputMode="url" autoComplete="url" placeholder={t('qr.ph.url')} value={form.url} onChange={setField('url')} />
                {form.url && (
                  <button className="qr-clear" onClick={() => setForm((f) => ({ ...f, url: '' }))} aria-label={t('hx.clear')}>
                    <X size={13} weight="bold" />
                  </button>
                )}
              </label>
            )}
            {type === 'text' && <textarea ref={firstField} className="of-input qr-area" rows={4} maxLength={1200} placeholder={t('qr.ph.text')} value={form.text} onChange={setField('text')} />}
            {type === 'wifi' && (
              <div className="qr-stack">
                <input ref={firstField} className="of-input" placeholder={t('qr.wifi.ssid')} value={form.ssid} onChange={setField('ssid')} />
                {form.enc !== 'nopass' && <input className="of-input" placeholder={t('qr.wifi.pass')} value={form.pass} onChange={setField('pass')} />}
                <div className="of-seg">
                  {['WPA', 'WEP', 'nopass'].map((e) => (
                    <button key={e} className={form.enc === e ? 'on' : ''} onClick={() => setForm((f) => ({ ...f, enc: e }))}>
                      {e === 'nopass' ? t('qr.wifi.open') : e}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {type === 'phone' && <input ref={firstField} className="of-input" inputMode="tel" placeholder={t('qr.ph.phone')} value={form.phone} onChange={setField('phone')} />}
            {type === 'email' && (
              <div className="qr-stack">
                <input ref={firstField} className="of-input" inputMode="email" placeholder={t('qr.ph.email')} value={form.email} onChange={setField('email')} />
                <input className="of-input" placeholder={t('qr.email.subject')} value={form.subject} onChange={setField('subject')} />
              </div>
            )}

            <h4>{t('qr.logo')}</h4>
            <div className="qr-logos">
              <button className={logoMode === 'qalam' ? 'on' : ''} onClick={() => setLogoMode('qalam')}>
                <img src="/favicon.svg" alt="" />
                <b>Qalam AI</b>
                <small className="free">{t('qr.logo.free')}</small>
              </button>
              <button
                className={logoMode === 'own' ? 'on' : ''}
                onClick={() => (ownLogo ? setLogoMode('own') : logoPicker.current?.click())}
              >
                {ownLogo ? <img src={ownLogo} alt="" /> : <span className="qr-up"><UploadSimple size={20} weight="bold" /></span>}
                <b>{t('qr.logo.own')}</b>
                <small className="coin"><Coins size={11} weight="fill" /> {cost}</small>
              </button>
              <button className={logoMode === 'none' ? 'on' : ''} onClick={() => setLogoMode('none')}>
                <span className="qr-up none"><X size={18} weight="bold" /></span>
                <b>{t('qr.logo.none')}</b>
                <small className="coin"><Coins size={11} weight="fill" /> {cost}</small>
              </button>
            </div>
            {logoMode === 'own' && ownLogo && (
              <button className="fs-btn ghost qr-change" onClick={() => logoPicker.current?.click()}>
                <UploadSimple size={14} weight="bold" /> {t('qr.changeLogo')}
              </button>
            )}
            <p className="qr-note">
              {logoMode === 'qalam' ? (
                <><Sparkle size={12} weight="fill" /> {t('qr.logo.freeHint')}</>
              ) : paid.has(ref) && !empty ? (
                <><CheckCircle size={12} weight="fill" /> {t('qr.unlocked')}</>
              ) : (
                <><LockSimple size={12} weight="fill" /> {t('qr.logo.paidHint', { n: cost })}</>
              )}
            </p>

            <h4>{t('qr.frame')}</h4>
            <div className="of-seg qr-frames">
              {FRAMES.map((fr) => (
                <button key={fr} className={design.frame === fr ? 'on' : ''} onClick={() => setCustom((c) => ({ ...c, frame: fr }))}>
                  {t(`qr.fr.${fr}`)}
                </button>
              ))}
            </div>
            {design.frame !== 'none' && (
              <input className="of-input" maxLength={28} placeholder={t('qr.caption')} value={caption} onChange={(e) => setCaption(e.target.value)} />
            )}
          </section>

          {/* ── middle: the stage ── */}
          <section className="qr-stage-col">
            <div className={`qr-stage ${empty ? 'idle' : 'live'}`}>
              <div className="qr-glow" style={{ '--g1': eyeSolid, '--g2': fgSolid }} />
              {main ? (
                <img key={designId} className="qr-main" src={svgUrl(main.svg)} alt={t('qr.title')} draggable="false" />
              ) : (
                <div className="qr-err">
                  <WarningCircle size={30} weight="duotone" /> {t('qr.tooLong')}
                </div>
              )}
              {!empty && main && <span className="qr-sweep" aria-hidden="true" />}
              <div className="qr-chips">
                {empty ? (
                  <span className="qr-chip">{t('qr.empty')}</span>
                ) : (
                  <>
                    {scan === true && (
                      <span className="qr-chip ok">
                        <SealCheck size={14} weight="fill" /> {t('qr.scanOk')}
                      </span>
                    )}
                    {scan === false && (
                      <span className="qr-chip bad">
                        <WarningCircle size={14} weight="fill" /> {t('qr.scanBad')}
                      </span>
                    )}
                    {main && <span className="qr-chip">{t('qr.modules', { n: main.modules })}</span>}
                  </>
                )}
              </div>
            </div>

            <div className="qr-gallery-head">
              <h4>{t('qr.designs')}</h4>
              <small>{DESIGNS.length}</small>
            </div>
            <div className="qr-gallery">
              {gallery.map((g) => (
                <button key={g.id} className={designId === g.id ? 'on' : ''} onClick={() => pickDesign(g.id)} title={t(`qr.d.${g.id}`)}>
                  <span className="qr-thumb">{g.url && <img src={g.url} alt="" loading="lazy" draggable="false" />}</span>
                  <small>{t(`qr.d.${g.id}`)}</small>
                </button>
              ))}
            </div>
          </section>

          {/* ── right: fine tuning and download ── */}
          <aside className="qr-col qr-side">
            <div className="qr-row-head">
              <h4>{t('qr.custom')}</h4>
              {Object.keys(custom).length > 0 && (
                <button className="qr-reset" onClick={() => setCustom({})}>
                  <ArrowCounterClockwise size={12} weight="bold" /> {t('qr.reset')}
                </button>
              )}
            </div>
            <div className="qr-swatches">
              <Swatch label={t('qr.color.fg')} value={fgSolid} onChange={(v) => setCustom((c) => ({ ...c, fg: v }))} />
              <Swatch label={t('qr.color.eye')} value={eyeSolid} onChange={(v) => setCustom((c) => ({ ...c, eyeColor: v, pupilColor: v }))} />
              <Swatch label={t('qr.color.bg')} value={bgSolid} onChange={(v) => setCustom((c) => ({ ...c, bg: v }))} />
            </div>

            <label className="qr-label">{t('qr.dots')}</label>
            <div className="qr-shapes">
              {DOT_STYLES.map((s) => (
                <button key={s} className={design.dots === s ? 'on' : ''} onClick={() => setCustom((c) => ({ ...c, dots: s }))} title={shapeName(s)}>
                  <i className={`qs qs-${s}`} />
                </button>
              ))}
            </div>
            <label className="qr-label">{t('qr.eyes')}</label>
            <div className="qr-shapes">
              {EYE_STYLES.map((s) => (
                <button key={s} className={design.eye === s ? 'on' : ''} onClick={() => setCustom((c) => ({ ...c, eye: s }))} title={shapeName(s)}>
                  <i className={`qe qe-${s}`} />
                </button>
              ))}
            </div>
            <label className="qr-label">{t('qr.pupils')}</label>
            <div className="qr-shapes">
              {PUPIL_STYLES.map((s) => (
                <button key={s} className={design.pupil === s ? 'on' : ''} onClick={() => setCustom((c) => ({ ...c, pupil: s }))} title={shapeName(s)}>
                  <i className={`qp qp-${s}`} />
                </button>
              ))}
            </div>

            <div className="qr-dl">
              <h4>{t('qr.download')}</h4>
              <div className="of-seg">
                {FORMATS.map((x) => (
                  <button key={x} className={format === x ? 'on' : ''} onClick={() => setFormat(x)}>
                    {x.toUpperCase()}
                  </button>
                ))}
              </div>
              {(format === 'png' || format === 'jpg') && (
                <div className="of-seg sizes">
                  {SIZES.map((s) => (
                    <button key={s} className={px === s ? 'on' : ''} onClick={() => setPx(s)}>
                      {s === 4096 ? '4K' : s === 2048 ? '2K' : '1K'}
                    </button>
                  ))}
                </div>
              )}
              <small className="qr-hint">{format === 'svg' ? t('qr.hint.svg') : format === 'pdf' ? t('qr.hint.pdf') : t('qr.hint.px', { px })}</small>
              <button className="fs-btn dark lg block qr-go" disabled={busy || !main} onClick={download}>
                <DownloadSimple size={18} weight="bold" />
                {busy ? t('qr.preparing') : needsPay && !empty ? t('qr.payDownload', { n: cost }) : t('qr.downloadBtn')}
              </button>
            </div>
          </aside>
        </div>
      </div>
      <input ref={logoPicker} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { pickLogo(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
