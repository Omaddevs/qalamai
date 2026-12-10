// «Promokodlar»: codes for partners who advertise QalamAI. Each code offers a reward the user picks
// (coins or a discount); the payments of the accounts that came with it are summed, the partner's
// percentage of that sum is their share, and payouts to them are recorded here.
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight, BadgePercent, CalendarClock, Check, Coins, Copy, Link2, Pencil, Plus, Search, Sparkles, Trash2, Users, Wallet, Wand2, X,
} from 'lucide-react'
import { admin } from './api.js'
import { AreaChart, Sparkline } from './charts.jsx'
import { ago, dateOnly, dateTime, fmt } from './format.js'
import { Avatar, ErrorBox, PageHead, RefreshButton, Segmented, useLoad } from './parts.jsx'
import UserDrawer from './UserDrawer.jsx'
import { codeFromName, discountedPrice, normCode, partnerShare, promoLink } from '../../shared/promoCodes.js'
import './promocodes.css'

const STATE = {
  active: { label: 'Faol', cls: 'ok' },
  paused: { label: 'Töxtatilgan', cls: 'muted' },
  expired: { label: 'Muddati tugagan', cls: 'warn' },
  used: { label: 'Limit tugagan', cls: 'warn' },
}
const som = (n) => `${fmt(n)} söm`
const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
const origin = () => window.location.origin

function useCopy() {
  const [copied, setCopied] = useState(null)
  const copy = (key, text) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(key)
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1400)
    })
  }
  return [copied, copy]
}

export default function PromoCodesPage() {
  const { data, error, busy, reload } = useLoad(() => admin.promoCodes(), [])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('revenue')
  const [editing, setEditing] = useState(null) // null | 'new' | code
  const [openId, setOpenId] = useState(null)
  const [msg, setMsg] = useState(null)

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = (data?.items ?? []).filter(
      (c) =>
        (filter === 'all' || (filter === 'active' ? c.state === 'active' : filter === 'paused' ? c.state === 'paused' : c.state === 'expired' || c.state === 'used')) &&
        (!needle || `${c.code} ${c.partner} ${c.contact ?? ''}`.toLowerCase().includes(needle)),
    )
    const by = {
      revenue: (a, b) => b.stats.revenue - a.stats.revenue || b.stats.uses - a.stats.uses,
      owed: (a, b) => b.stats.owed - a.stats.owed,
      uses: (a, b) => b.stats.uses - a.stats.uses,
      new: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    }[sort]
    return [...list].sort(by)
  }, [data, q, filter, sort])

  const toggle = async (c) => {
    try {
      await admin.setPromoCodeActive(c.id, !c.active)
      setMsg({ ok: true, text: `${c.code} ${c.active ? 'töxtatildi' : 'yoqildi'}` })
      reload()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const t = data?.totals
  const counts = useMemo(() => {
    const all = data?.items ?? []
    return {
      all: all.length,
      active: all.filter((c) => c.state === 'active').length,
      paused: all.filter((c) => c.state === 'paused').length,
      ended: all.filter((c) => c.state === 'expired' || c.state === 'used').length,
    }
  }, [data])

  return (
    <div className="ad-page apc">
      <PageHead title="Promokodlar" sub="Hamkorlar uçun kodlar: sovğa yoki çegirma, hamkor ulushi va ular olib kelgan tushum">
        <RefreshButton onClick={reload} busy={busy} />
        <button className="ad-btn ad-btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Yangi promokod
        </button>
      </PageHead>
      {error && !data && <ErrorBox error={error} onRetry={reload} />}
      {msg && (
        <p className={`apc-msg ${msg.ok ? 'ok' : 'bad'}`} onAnimationEnd={() => setTimeout(() => setMsg(null), 2200)}>
          {msg.ok ? <Check size={15} /> : <X size={15} />} {msg.text}
        </p>
      )}

      {t ? <Hero totals={t} daily={data.daily} /> : !error && <div className="apc-hero apc-sk" />}

      {data && (
        <>
          <div className="apc-toolbar">
            <label className="apc-search">
              <Search size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kod, hamkor yoki kontakt böyiça qidiriş" />
            </label>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `Hammasi ${counts.all}` },
                { value: 'active', label: `Faol ${counts.active}` },
                { value: 'paused', label: `Töxtatilgan ${counts.paused}` },
                { value: 'ended', label: `Tugagan ${counts.ended}` },
              ]}
            />
            <select className="apc-sort" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Saralaş">
              <option value="revenue">Tushum böyiça</option>
              <option value="owed">Qarz böyiça</option>
              <option value="uses">Işlatiliş böyiça</option>
              <option value="new">Eng yangi</option>
            </select>
          </div>

          {data.items.length === 0 ? (
            <Empty onCreate={() => setEditing('new')} />
          ) : items.length === 0 ? (
            <p className="apc-none">Hech narsa topilmadi</p>
          ) : (
            <div className="apc-grid">
              {items.map((c, i) => (
                <Ticket key={c.id} c={c} i={i} onOpen={() => setOpenId(c.id)} onEdit={() => setEditing(c)} onToggle={() => toggle(c)} />
              ))}
            </div>
          )}
        </>
      )}

      {editing && (
        <Editor
          code={editing === 'new' ? null : editing}
          limits={data?.limits}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null)
            setMsg({ ok: true, text })
            reload()
          }}
        />
      )}
      {openId && (
        <Detail
          id={openId}
          onClose={() => setOpenId(null)}
          onEdit={(c) => {
            setOpenId(null)
            setEditing(c)
          }}
          onChanged={reload}
        />
      )}
    </div>
  )
}

/* ───────── the money panel at the top ───────── */

function Hero({ totals: t, daily }) {
  const chart = daily.map((d) => d.som)
  const month = chart.reduce((a, b) => a + b, 0)
  return (
    <section className="apc-hero">
      <span className="apc-hero-glow" aria-hidden="true" />
      <div className="apc-hero-main">
        <span className="apc-hero-label">
          <Sparkles size={14} /> Hamkorlar olib kelgan tushum
        </span>
        <b className="apc-hero-sum">
          {fmt(t.revenue)} <small>söm</small>
        </b>
        <span className="apc-hero-sub">
          Oxirgi 30 kun: <b>{som(month)}</b> · {fmt(t.payers)} ta tölovçi
        </span>
        <div className="apc-hero-spark">
          <Sparkline values={chart} width={360} height={64} />
        </div>
      </div>
      <div className="apc-hero-side">
        <HeroStat icon={BadgePercent} label="Hamkorlarga hisoblangan" value={som(t.earned)} />
        <HeroStat icon={Wallet} label="Tölab berilgan" value={som(t.paid)} />
        <HeroStat icon={Coins} label="Tölaniši kerak" value={som(t.owed)} lime />
      </div>
      <div className="apc-hero-chips">
        <span>
          <i className="on" /> {fmt(t.active)} faol / {fmt(t.codes)} kod
        </span>
        <span>
          <Users size={13} /> {fmt(t.uses)} ta foydalanuvçi işlatdi
        </span>
        <span>
          <Coins size={13} /> {fmt(t.coinsGiven)} coin sovğa
        </span>
        <span>
          <BadgePercent size={13} /> {som(t.discounts)} çegirma
        </span>
      </div>
    </section>
  )
}

const HeroStat = ({ icon: Icon, label, value, lime }) => (
  <div className={`apc-hero-stat ${lime ? 'lime' : ''}`}>
    <span>
      <Icon size={15} /> {label}
    </span>
    <b>{value}</b>
  </div>
)

/* ───────── one code as a ticket ───────── */

function Ticket({ c, i, onOpen, onEdit, onToggle }) {
  const [copied, copy] = useCopy()
  const st = STATE[c.state]
  const s = c.stats
  const usePct = c.maxUses ? Math.min(100, (s.uses / c.maxUses) * 100) : null
  return (
    <article className={`apc-ticket ${c.state}`} style={{ '--i': i }}>
      <div className="apc-stub" onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <span className="apc-stub-av">{initials(c.partner)}</span>
        <b title={c.partner}>{c.partner || 'Hamkorsiz'}</b>
        <small title={c.contact ?? ''}>{c.contact || '—'}</small>
        <span className="apc-stub-pct">
          {c.commission}
          <small>%</small>
        </span>
        <span className="apc-stub-cap">ulush</span>
      </div>
      <div className="apc-main">
        <div className="apc-main-top">
          <span className={`apc-state ${st.cls}`}>
            <i /> {st.label}
          </span>
          <div className="apc-main-tools">
            <button className="ad-icon" title="Tahrirlaş" onClick={onEdit}>
              <Pencil size={15} />
            </button>
            <button type="button" role="switch" aria-checked={c.active} aria-label={c.active ? 'Töxtatiş' : 'Yoqiş'} title={c.active ? 'Töxtatiş' : 'Yoqiş'} className={`ad-pr-switch ${c.active ? 'on' : ''}`} onClick={onToggle}>
              <span />
            </button>
          </div>
        </div>
        <div className="apc-code-row">
          <button className="apc-code" onClick={() => copy('code', c.code)} title="Kodni nusxalaş">
            {c.code}
            {copied === 'code' ? <Check size={15} /> : <Copy size={15} />}
          </button>
          <button className="apc-link" onClick={() => copy('link', promoLink(c.code, origin()))} title={promoLink(c.code, origin())}>
            {copied === 'link' ? <Check size={14} /> : <Link2 size={14} />} {copied === 'link' ? 'Nusxalandi' : 'Havola'}
          </button>
        </div>
        <div className="apc-rewards">
          {c.coins > 0 && (
            <span className="apc-rw coins">
              <Coins size={13} /> +{fmt(c.coins)} coin
            </span>
          )}
          {c.coins > 0 && c.discount > 0 && <span className="apc-rw-or">yoki</span>}
          {c.discount > 0 && (
            <span className="apc-rw disc">
              <BadgePercent size={13} /> −{c.discount}% {c.discountRepeat ? 'har xaridga' : '1 marta'}
            </span>
          )}
          {c.expiresAt && (
            <span className="apc-rw date" title={dateTime(c.expiresAt)}>
              <CalendarClock size={13} /> {dateOnly(c.expiresAt)} gaça
            </span>
          )}
        </div>
        <div className="apc-stats">
          <div>
            <small>Işlatdi</small>
            <b>
              {fmt(s.uses)}
              {c.maxUses ? <em> / {fmt(c.maxUses)}</em> : null}
            </b>
            {usePct != null && (
              <span className="apc-bar">
                <i style={{ width: `${usePct}%` }} />
              </span>
            )}
          </div>
          <div>
            <small>Tölovçi</small>
            <b>{fmt(s.payers)}</b>
          </div>
          <div>
            <small>Tushum</small>
            <b>{fmt(s.revenue)}</b>
          </div>
          <div className="owed">
            <small>Qarz</small>
            <b>{fmt(s.owed)}</b>
          </div>
        </div>
        <button className="apc-more" onClick={onOpen}>
          {s.lastUse ? `Oxirgi: ${ago(s.lastUse)}` : 'Hali işlatilmagan'}
          <span>
            Batafsil <ArrowUpRight size={14} />
          </span>
        </button>
      </div>
    </article>
  )
}

function Empty({ onCreate }) {
  return (
    <div className="apc-empty">
      <div className="apc-empty-art" aria-hidden="true">
        <span className="t1">FERUZBEK20</span>
        <span className="t2">−20%</span>
        <span className="t3">+30 coin</span>
      </div>
      <h3>Birinçi promokodni yarating</h3>
      <p>Reklama qiladigan hamkoringiz uçun kod oçing: foydalanuvçi coin yoki çegirmani tanlaydi, siz esa hamkor olib kelgan tushumni va uning ulushini şu yerda körasiz.</p>
      <button className="ad-btn ad-btn-primary" onClick={onCreate}>
        <Plus size={16} /> Promokod yaratiş
      </button>
    </div>
  )
}

/* ───────── create / edit ───────── */

const EMPTY = { code: '', partner: '', contact: '', note: '', coins: 30, discount: 20, discountRepeat: false, commission: 20, maxUses: 0, expiresAt: null, active: true }
const COIN_CHIPS = [10, 20, 30, 50, 100]
const DISC_CHIPS = [10, 15, 20, 25, 30, 50]
const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '')

function Editor({ code, limits, onClose, onSaved }) {
  const [v, setV] = useState(() =>
    code
      ? { ...EMPTY, ...code, contact: code.contact ?? '', note: code.note ?? '' }
      : { ...EMPTY },
  )
  const [useCoins, setUseCoins] = useState(code ? code.coins > 0 : true)
  const [useDisc, setUseDisc] = useState(code ? code.discount > 0 : true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [codeTouched, setCodeTouched] = useState(Boolean(code))
  const set = (patch) => setV((x) => ({ ...x, ...patch }))
  const L = limits ?? { coins: { max: 1000 }, discount: { max: 90 }, commission: { max: 100 } }

  // the code follows the partner's name until it is typed by hand
  const onPartner = (partner) => set({ partner, ...(codeTouched ? {} : { code: partner.trim() ? codeFromName(partner, 20) : '' }) })

  const revenueNow = code?.stats.revenue ?? 0
  const sample = revenueNow > 0 ? revenueNow : 1_000_000
  const coins = useCoins ? v.coins : 0
  const discount = useDisc ? v.discount : 0
  const valid = normCode(v.code).length >= 3 && (coins > 0 || discount > 0)

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const save = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    const body = {
      code: normCode(v.code),
      partner: v.partner.trim(),
      contact: v.contact.trim() || null,
      note: v.note.trim() || null,
      coins,
      discount,
      discountRepeat: Boolean(v.discountRepeat),
      commission: Number(v.commission) || 0,
      maxUses: Number(v.maxUses) || 0,
      expiresAt: v.expiresAt ? new Date(`${toDateInput(v.expiresAt)}T23:59:59+05:00`).toISOString() : null,
      active: v.active,
    }
    try {
      if (code) await admin.updatePromoCode(code.id, body)
      else await admin.createPromoCode(body)
      onSaved(code ? `${body.code} saqlandi` : `${body.code} yaratildi — havolani hamkorga yuboring`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    const used = code.stats.uses > 0
    const ask = used
      ? `${code.code} promokodidan ${code.stats.uses} kişi foydalangan.\n\nÖçirilsa: kod endi işlamaydi, uni işlatganlarning doimiy çegirmasi yöqoladi, hamkor tushumi va tölov yozuvlari ham öçadi. Berilgan coinlar va tölangan buyurtmalar qoladi.\n\nBaribir öçirasizmi?`
      : `${code.code} promokodini öçirasizmi?`
    if (!confirm(ask)) return
    try {
      await admin.deletePromoCode(code.id, used)
      onSaved(`${code.code} öçirildi`)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="ad-drawer-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="ad-drawer apc-editor" role="dialog" aria-modal="true" aria-label={code ? 'Promokodni tahrirlaş' : 'Yangi promokod'}>
        <button className="ad-icon ad-drawer-x" onClick={onClose} aria-label="Yopiş">
          <X size={18} />
        </button>
        <div className="apc-ed-head">
          <span className="apc-ed-kicker">{code ? 'Tahrirlaş' : 'Yangi promokod'}</span>
          <h2>{v.partner.trim() ? `${v.partner.trim()} uçun kod` : 'Hamkor uçun kod'}</h2>
        </div>

        {/* live preview */}
        <div className="apc-preview">
          <div className="apc-preview-stub">
            <span>{initials(v.partner)}</span>
            <b>{v.commission}%</b>
          </div>
          <div className="apc-preview-main">
            <code>{normCode(v.code) || 'KOD'}</code>
            <div>
              {coins > 0 && <span className="apc-rw coins">+{coins} coin</span>}
              {coins > 0 && discount > 0 && <span className="apc-rw-or">yoki</span>}
              {discount > 0 && <span className="apc-rw disc">−{discount}%</span>}
              {!coins && !discount && <span className="apc-rw-none">Sovğa tanlanmagan</span>}
            </div>
          </div>
        </div>

        <div className="apc-ed-body">
          <Section n="1" title="Hamkor" hint="Kim reklama qiladi — ismi kod va hisobotda körinadi">
            <div className="apc-row2">
              <label className="ad-field">
                <span>Ismi</span>
                <input className="ad-input" value={v.partner} onChange={(e) => onPartner(e.target.value)} placeholder="Feruzbek" maxLength={80} autoFocus={!code} />
              </label>
              <label className="ad-field">
                <span>Kontakt</span>
                <input className="ad-input" value={v.contact} onChange={(e) => set({ contact: e.target.value })} placeholder="@feruzbek yoki +998…" maxLength={120} />
              </label>
            </div>
          </Section>

          <Section n="2" title="Kod" hint="Foydalanuvçi şuni kiritadi. Lotin harflari, raqam, «-» va «_»">
            <div className="apc-code-input">
              <input
                className="ad-input"
                value={v.code}
                onChange={(e) => {
                  setCodeTouched(true)
                  set({ code: e.target.value.toUpperCase().replace(/\s+/g, '') })
                }}
                placeholder="FERUZBEK20"
                maxLength={24}
                aria-invalid={v.code !== '' && normCode(v.code).length < 3}
              />
              <button type="button" className="ad-btn" onClick={() => (setCodeTouched(true), set({ code: codeFromName(v.partner || 'QALAM') }))} title="Ismdan yangi kod">
                <Wand2 size={15} /> Yaratiş
              </button>
            </div>
            {normCode(v.code).length >= 3 && <p className="apc-linkline">{promoLink(normCode(v.code), origin())}</p>}
          </Section>

          <Section n="3" title="Sovğa" hint="Foydalanuvçi ikkisidan bittasini özi tanlaydi">
            <div className={`apc-reward ${useCoins ? 'on' : ''}`}>
              <label className="apc-reward-head">
                <input type="checkbox" checked={useCoins} onChange={(e) => setUseCoins(e.target.checked)} />
                <span className="apc-check" />
                <Coins size={16} /> Qöşimça coin
                <b>+{v.coins}</b>
              </label>
              {useCoins && (
                <div className="apc-reward-body">
                  <div className="apc-chips">
                    {COIN_CHIPS.map((n) => (
                      <button key={n} type="button" className={v.coins === n ? 'on' : ''} onClick={() => set({ coins: n })}>
                        +{n}
                      </button>
                    ))}
                    <input type="number" className="ad-input apc-num" min={1} max={L.coins.max} value={v.coins} onChange={(e) => set({ coins: Math.max(0, Math.min(L.coins.max, Math.round(Number(e.target.value) || 0))) })} />
                  </div>
                </div>
              )}
            </div>
            <div className={`apc-reward ${useDisc ? 'on' : ''}`}>
              <label className="apc-reward-head">
                <input type="checkbox" checked={useDisc} onChange={(e) => setUseDisc(e.target.checked)} />
                <span className="apc-check" />
                <BadgePercent size={16} /> Coin xaridiga çegirma
                <b>−{v.discount}%</b>
              </label>
              {useDisc && (
                <div className="apc-reward-body">
                  <div className="apc-chips">
                    {DISC_CHIPS.map((n) => (
                      <button key={n} type="button" className={v.discount === n ? 'on' : ''} onClick={() => set({ discount: n })}>
                        {n}%
                      </button>
                    ))}
                  </div>
                  <input type="range" className="apc-range" min={1} max={L.discount.max} value={v.discount} onChange={(e) => set({ discount: Number(e.target.value) })} style={{ '--p': `${(v.discount / L.discount.max) * 100}%` }} />
                  <div className="apc-seg2">
                    <button type="button" className={!v.discountRepeat ? 'on' : ''} onClick={() => set({ discountRepeat: false })}>
                      Bir marta
                    </button>
                    <button type="button" className={v.discountRepeat ? 'on' : ''} onClick={() => set({ discountRepeat: true })}>
                      Har bir xaridga
                    </button>
                  </div>
                  <p className="apc-example">
                    Misol: 300 coin paketi <s>{fmt(30000)}</s> → <b>{som(discountedPrice(30000, v.discount))}</b>
                  </p>
                </div>
              )}
            </div>
          </Section>

          <Section n="4" title="Hamkor ulushi" hint="Kod bilan kelganlarning barça tölovlaridan hamkorga tegişli foiz">
            <div className="apc-commission">
              <input type="range" className="apc-range" min={0} max={50} value={Math.min(50, v.commission)} onChange={(e) => set({ commission: Number(e.target.value) })} style={{ '--p': `${(Math.min(50, v.commission) / 50) * 100}%` }} />
              <label className="apc-pct-input">
                <input type="number" min={0} max={L.commission.max} value={v.commission} onChange={(e) => set({ commission: Math.max(0, Math.min(L.commission.max, Math.round(Number(e.target.value) || 0))) })} />%
              </label>
            </div>
            <div className="apc-calc">
              <span>{revenueNow > 0 ? 'Hozirgi tushumdan' : 'Misol uçun'}</span>
              <b>{som(sample)}</b>
              <span>→ {v.partner.trim() || 'hamkor'} oladi</span>
              <b className="lime">{som(partnerShare(sample, v.commission))}</b>
            </div>
          </Section>

          <Section n="5" title="Çeklovlar" hint="Böş qoldirsangiz — çeklovsiz">
            <div className="apc-row2">
              <label className="ad-field">
                <span>Necha kişi işlata oladi</span>
                <input className="ad-input" type="number" min={0} value={v.maxUses || ''} placeholder="Çeksiz" onChange={(e) => set({ maxUses: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
              </label>
              <label className="ad-field">
                <span>Amal qiliş muddati</span>
                <input className="ad-input" type="date" value={toDateInput(v.expiresAt)} onChange={(e) => set({ expiresAt: e.target.value || null })} />
              </label>
            </div>
            <label className="ad-field">
              <span>Izoh (faqat adminlarga)</span>
              <input className="ad-input" value={v.note} onChange={(e) => set({ note: e.target.value })} placeholder="Masalan: Instagram reklama, dekabr" maxLength={500} />
            </label>
            <label className="apc-active-row">
              <button type="button" role="switch" aria-checked={v.active} className={`ad-pr-switch ${v.active ? 'on' : ''}`} onClick={() => set({ active: !v.active })}>
                <span />
              </button>
              {v.active ? 'Faol — hozirning özida işlaydi' : 'Töxtatilgan — kiritib bölmaydi'}
            </label>
          </Section>
        </div>

        {error && <p className="apc-error">{error}</p>}
        <div className="apc-ed-foot">
          {code && (
            <button className="ad-btn ad-btn-danger" onClick={remove} title="Öçiriş">
              <Trash2 size={15} />
            </button>
          )}
          <span className="apc-ed-spacer" />
          <button className="ad-btn" onClick={onClose}>
            Bekor qiliş
          </button>
          <button className="ad-btn ad-btn-primary" disabled={!valid || busy} onClick={save}>
            <Check size={16} /> {busy ? 'Saqlanmoqda…' : code ? 'Saqlaş' : 'Yaratiş'}
          </button>
        </div>
      </aside>
    </div>
  )
}

const Section = ({ n, title, hint, children }) => (
  <section className="apc-sec">
    <header>
      <span className="apc-sec-n">{n}</span>
      <div>
        <h4>{title}</h4>
        {hint && <p>{hint}</p>}
      </div>
    </header>
    <div className="apc-sec-body">{children}</div>
  </section>
)

/* ───────── one partner's code in detail ───────── */

function Detail({ id, onClose, onEdit, onChanged }) {
  const { data, error, reload } = useLoad(() => admin.promoCode(id), [id])
  const [tab, setTab] = useState('people')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [user, setUser] = useState(null)
  const [copied, copy] = useCopy()

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !user && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose, user])

  const c = data?.code
  const pay = async () => {
    const n = Math.round(Number(String(amount).replace(/\s/g, '')))
    if (!n || n < 1 || busy) return
    setBusy(true)
    setErr(null)
    try {
      await admin.addPromoPayout(id, n, note.trim() || null)
      setAmount('')
      setNote('')
      reload()
      onChanged()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  const unpay = async (p) => {
    if (!confirm(`${som(p.amount)} tölov yozuvini öçirasizmi?`)) return
    await admin.deletePromoPayout(id, p.id).catch((e) => setErr(e.message))
    reload()
    onChanged()
  }

  return (
    <div className="ad-drawer-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="ad-drawer apc-detail" role="dialog" aria-modal="true" aria-label="Promokod">
        <button className="ad-icon ad-drawer-x" onClick={onClose} aria-label="Yopiş">
          <X size={18} />
        </button>
        {error && !data && <ErrorBox error={error} onRetry={reload} />}
        {!c ? (
          <div className="ad-drawer-sk">
            <div className="apc-sk" style={{ height: 120 }} />
            <div className="apc-sk" style={{ height: 220 }} />
          </div>
        ) : (
          <>
            <div className="apc-dt-hero">
              <span className="apc-dt-av">{initials(c.partner)}</span>
              <div className="apc-dt-who">
                <span className={`apc-state ${STATE[c.state].cls}`}>
                  <i /> {STATE[c.state].label}
                </span>
                <h2>{c.partner || 'Hamkorsiz'}</h2>
                <p>{c.contact || 'Kontakt yozilmagan'}</p>
              </div>
              <div className="apc-dt-code">
                <button className="apc-code" onClick={() => copy('code', c.code)}>
                  {c.code} {copied === 'code' ? <Check size={15} /> : <Copy size={15} />}
                </button>
                <button className="apc-link" onClick={() => copy('link', promoLink(c.code, origin()))}>
                  {copied === 'link' ? <Check size={14} /> : <Link2 size={14} />} {copied === 'link' ? 'Nusxalandi' : 'Havolani nusxalaş'}
                </button>
                <button className="ad-btn apc-dt-edit" onClick={() => onEdit(c)}>
                  <Pencil size={14} /> Tahrirlaş
                </button>
              </div>
            </div>

            <div className="apc-ledger">
              <div>
                <small>Tushum</small>
                <b>{fmt(c.stats.revenue)}</b>
                <em>{fmt(c.stats.orders)} ta tölov · {fmt(c.stats.payers)} kişi</em>
              </div>
              <span className="apc-op">×</span>
              <div>
                <small>Ulush</small>
                <b>{c.commission}%</b>
                <em>hamkorga</em>
              </div>
              <span className="apc-op">=</span>
              <div>
                <small>Hisoblangan</small>
                <b>{fmt(c.stats.earned)}</b>
                <em>söm</em>
              </div>
              <span className="apc-op">−</span>
              <div>
                <small>Tölangan</small>
                <b>{fmt(c.stats.paid)}</b>
                <em>söm</em>
              </div>
              <span className="apc-op">=</span>
              <div className="owed">
                <small>Qarz</small>
                <b>{fmt(c.stats.owed)}</b>
                <em>söm</em>
              </div>
            </div>

            <div className="apc-dt-card">
              <div className="apc-dt-card-head">
                <h4>Tushum — oxirgi 30 kun</h4>
                <span>
                  {fmt(c.stats.uses)} ta işlatildi · {fmt(c.stats.coinUses)} coin, {fmt(c.stats.discountUses)} çegirma tanladi
                </span>
              </div>
              <AreaChart id={`pc-${id}`} name="söm" height={190} data={data.daily.map((d) => ({ label: d.day.slice(8), sub: dateOnly(d.day), value: d.som }))} />
            </div>

            <div className="apc-payout">
              <div className="apc-payout-head">
                <Wallet size={17} />
                <div>
                  <h4>Hamkorga tölov qayd etiş</h4>
                  <p>Pulni ötkazgandan keyin şu yerga yozing — qarz kamayadi</p>
                </div>
              </div>
              <div className="apc-payout-row">
                <input className="ad-input" inputMode="numeric" placeholder={c.stats.owed ? `${fmt(c.stats.owed)} söm` : 'Summa, söm'} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ''))} />
                <input className="ad-input" placeholder="Izoh: karta, Click…" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                {c.stats.owed > 0 && (
                  <button className="ad-btn" type="button" onClick={() => setAmount(String(c.stats.owed))}>
                    Butun qarz
                  </button>
                )}
                <button className="ad-btn ad-btn-primary" disabled={!amount || busy} onClick={pay}>
                  <Check size={15} /> Qayd etiş
                </button>
              </div>
              {err && <p className="apc-error">{err}</p>}
            </div>

            <div className="apc-tabs">
              <Segmented
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'people', label: `Foydalanuvçilar ${data.people.length}` },
                  { value: 'orders', label: `Tölovlar ${data.orders.length}` },
                  { value: 'payouts', label: `Hamkorga ${data.payouts.length}` },
                ]}
              />
            </div>

            {tab === 'people' && (
              <div className="apc-list">
                {data.people.map((p) => (
                  <button key={p.id} className="apc-li" onClick={() => setUser(p.id)}>
                    <Avatar u={{ id: p.id, name: p.name, avatarUrl: p.avatarUrl }} size={34} />
                    <span className="apc-li-text">
                      <b>{p.name || 'Nomsiz'}</b>
                      <small>
                        {p.choice === 'coins' ? `+${p.coins} coin oldi` : `−${p.discount}% çegirma`} · {ago(p.at)}
                      </small>
                    </span>
                    <span className="apc-li-num">
                      <b>{fmt(p.paid)}</b>
                      <small>{p.orders ? `${p.orders} ta tölov` : 'tölamagan'}</small>
                    </span>
                  </button>
                ))}
                {!data.people.length && <p className="apc-none">Hali hech kim bu kodni işlatmagan</p>}
              </div>
            )}
            {tab === 'orders' && (
              <div className="apc-list">
                {data.orders.map((o) => (
                  <button key={o.id} className="apc-li" onClick={() => setUser(o.user.id)}>
                    <span className={`apc-dot ${o.status}`} />
                    <span className="apc-li-text">
                      <b>{o.user.name || 'Nomsiz'}</b>
                      <small>
                        {fmt(o.coins)} coin · {o.method?.toUpperCase()} · {dateTime(o.at)} {o.status === 'pending' ? '· tekşirilmoqda' : ''}
                      </small>
                    </span>
                    <span className="apc-li-num">
                      <b>{fmt(o.amount)}</b>
                      <small>
                        {o.discount ? <s>{fmt(o.listAmount)}</s> : null} ulush {fmt(o.share)}
                      </small>
                    </span>
                  </button>
                ))}
                {!data.orders.length && <p className="apc-none">Bu kod bilan hali tölov qilinmagan</p>}
              </div>
            )}
            {tab === 'payouts' && (
              <div className="apc-list">
                {data.payouts.map((p) => (
                  <div key={p.id} className="apc-li static">
                    <span className="apc-li-ic">
                      <Wallet size={15} />
                    </span>
                    <span className="apc-li-text">
                      <b>{som(p.amount)}</b>
                      <small>
                        {dateTime(p.at)}
                        {p.note ? ` · ${p.note}` : ''}
                      </small>
                    </span>
                    <button className="ad-icon" title="Öçiriş" onClick={() => unpay(p)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
                {!data.payouts.length && <p className="apc-none">Hamkorga hali tölov qayd etilmagan</p>}
              </div>
            )}
            {c.note && <p className="apc-note">📝 {c.note}</p>}
          </>
        )}
      </aside>
      {user && <UserDrawer id={user} onClose={() => setUser(null)} />}
    </div>
  )
}
