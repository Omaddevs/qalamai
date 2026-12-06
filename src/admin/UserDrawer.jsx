import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ban, Check, Maximize2, CheckCheck, Coins, Copy, FileText, Globe, Laptop, LayoutTemplate, Link2, LogOut, Mail, MapPin, MessageSquare, Minus, Monitor, Phone, Plus, Send, ShieldCheck, Smartphone, Tablet, X } from 'lucide-react'
import { admin } from './api.js'
import { DEVICE, METHOD, REASON, SOURCE, ago, countryName, dateTime, fmt, pageLabel, timeOnly } from './format.js'
import { Avatar, Flag, MethodDot, useLoad } from './parts.jsx'
import { KINDS } from './kinds.jsx'
import { creationKind } from '../../shared/creations.js'

export const DEVICE_IC = { mobile: Smartphone, tablet: Tablet, desktop: Monitor }
export const PROFILE = {
  fullName: 'F.I.Ş.',
  uniId: 'OTM',
  uniCustom: 'OTM nomi',
  faculty: 'Fakultet',
  direction: 'Yönaliş',
  course: 'Kurs',
  group: 'Guruh',
  supervisor: 'Ilmiy rahbar',
  city: 'Şahar',
  year: 'Yil',
  phone: 'Telefon',
  company: 'Taşkilot',
  position: 'Lavozim',
  director: 'Rahbar',
  stir: 'STIR',
  address: 'Manzil',
  workType: 'Iş turi',
  topic: 'Mavzu',
  subject: 'Fan',
  updatedAt: 'Yangilangan',
}
export const PROFILE_SKIP = new Set(['bank', 'mfo', 'account'])

export default function UserDrawer({ id, onClose, onChanged }) {
  const { data, error, reload } = useLoad(() => admin.user(id), [id])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  // rendered into <body>: the page's entry animation (a transform) would otherwise make this
  // fixed layer as tall as the page, and the drawer's bottom could never be scrolled into view
  return createPortal(
    <div className="ad-drawer-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="ad-drawer" role="dialog" aria-modal="true" aria-label="Foydalanuvçi">
        <div className="ad-drawer-tools">
          <a className="ad-icon" href={`#users/${encodeURIComponent(id)}`} onClick={onClose} aria-label="Tölıq sahifa" title="Tölıq sahifa">
            <Maximize2 size={16} />
          </a>
          <button className="ad-icon" onClick={onClose} aria-label="Yopiş">
            <X size={18} />
          </button>
        </div>
        {error ? (
          <p className="ad-empty">{error.message}</p>
        ) : !data ? (
          <div className="ad-drawer-sk">
            <div className="ad-sk ad-sk-avatar" />
            <div className="ad-sk ad-sk-line" />
            <div className="ad-sk ad-sk-block" />
            <div className="ad-sk ad-sk-block" />
          </div>
        ) : (
          <Detail d={data} reload={() => (reload(), onChanged?.())} />
        )}
      </aside>
    </div>,
    document.querySelector('.ad-root') ?? document.body,
  )
}

function Detail({ d, reload }) {
  const u = d.user
  const s = u.signup
  const DevIc = DEVICE_IC[s.device] ?? Laptop
  const profile = Object.entries(u.profile ?? {}).filter(([k, v]) => v && typeof v !== 'object' && !PROFILE_SKIP.has(k) && !(k === 'uniId' && v === 'other'))
  const blocked = Boolean(u.blockedAt)
  return (
    <div className="ad-detail">
      <div className="ad-detail-hero">
        <Avatar u={u} size={64} />
        <div>
          <h3>{u.name || 'Ismsiz foydalanuvçi'}</h3>
          <div className="ad-detail-tags">
            {u.isGuest ? (
              <span className="ad-badge muted">Mehmon</span>
            ) : (
              <span className={`ad-badge m-${u.method ?? 'password'}`}>
                <MethodDot m={u.method ?? 'password'} /> {METHOD[u.method] ?? 'Email / telefon'}
              </span>
            )}
            {u.premium && <span className="ad-badge gold">Premium</span>}
            {u.role === 'admin' && <span className="ad-badge">admin</span>}
            {blocked && (
              <span className="ad-badge danger">
                <Ban size={12} /> Bloklangan
              </span>
            )}
          </div>
          <CopyId id={u.id} />
        </div>
      </div>

      {blocked && (
        <div className="ad-blocked-banner" role="status">
          <Ban size={18} />
          <div>
            <b>Bu hisob bloklangan</b>
            <span>
              {dateTime(u.blockedAt)}
              {u.blockedReason ? ` · ${u.blockedReason}` : ''}
            </span>
          </div>
        </div>
      )}

      <div className="ad-detail-stats">
        <div>
          <b>{fmt(u.coins)}</b>
          <span>coin</span>
        </div>
        <div>
          <b>{fmt(d.counts.designs)}</b>
          <span>dizayn</span>
        </div>
        <div>
          <b>{fmt(d.counts.documents)}</b>
          <span>hujjat</span>
        </div>
        <div>
          <b>{fmt(d.counts.files)}</b>
          <span>fayl</span>
        </div>
      </div>

      <Actions d={d} onDone={reload} />

      {d.created && <Created c={d.created} />}

      <Section title="Bağlanış">
        <Row icon={Mail} k="Email" v={u.email} copy />
        <Row icon={Phone} k="Telefon" v={u.phone && `${u.phone}${u.phoneVerifiedAt ? ' ✓' : ''}`} copy={u.phone} />
        <Row icon={Send} k="Telegram" v={u.telegramUsername ? <a href={`https://t.me/${u.telegramUsername}`} target="_blank" rel="noreferrer">@{u.telegramUsername}</a> : u.telegramId ? `ID ${u.telegramId}` : null} />
        <Row k="Kiriş usullari" v={[u.linked.google && 'Google', u.linked.telegram && 'Telegram', u.linked.password && 'Parol'].filter(Boolean).join(', ') || '—'} />
      </Section>

      <Section title="Röyxatdan ötiş">
        <Row k="Sana va vaqt" v={u.registeredAt ? dateTime(u.registeredAt) : 'Röyxatdan ötmagan (mehmon)'} />
        <Row k="Saytga birinçi kirgan" v={dateTime(u.createdAt)} />
        <Row icon={MapPin} k="Davlat" v={s.country ? <><Flag cc={s.country} /> {countryName(s.country)}</> : null} />
        <Row icon={DevIc} k="Qurilma" v={[DEVICE[s.device], s.browser, s.os].filter(Boolean).join(' · ') || null} />
        <Row icon={Globe} k="IP manzil" v={s.ip} copy />
        <Row icon={Link2} k="Manba" v={s.source ? `${SOURCE[s.source] ?? s.source}${s.referrer ? ` — ${s.referrer}` : ''}` : null} />
        {s.utm && <Row k="UTM" v={[s.utm.source, s.utm.medium, s.utm.campaign].filter(Boolean).join(' / ')} />}
        <Row k="Kiriş sahifasi" v={s.landing && pageLabel(s.landing)} />
      </Section>

      <Section title="Faollik">
        <Row k="Oxirgi faollik" v={`${ago(u.lastSeenAt)} · ${dateTime(u.lastSeenAt)}`} />
        {d.bio.length > 0 && <Row k="Link in Bio" v={d.bio.map((b) => `/b/${b.slug} (${fmt(b.views)} köriş)`).join(', ')} />}
      </Section>

      {profile.length > 0 && (
        <Section title="Titul profili">
          {profile.map(([k, v]) => (
            <Row key={k} k={PROFILE[k] ?? k} v={profileValue(k, v)} />
          ))}
        </Section>
      )}

      {d.ledger.length > 0 && (
        <Section title="Coin tarixi">
          <ul className="ad-ledger">
            {d.ledger.map((l, i) => (
              <li key={i}>
                <span className={`ad-ledger-d ${l.delta > 0 ? 'plus' : 'minus'}`}>{l.delta > 0 ? `+${fmt(l.delta)}` : fmt(l.delta)}</span>
                <span className="ad-two">
                  <span>
                    {REASON[l.reason] ?? l.reason}
                    {l.item ? ` · ${l.item}` : ''}
                  </span>
                  <small>
                    {dateTime(l.createdAt)}
                    {l.note ? ` · ${l.note}` : ''}
                  </small>
                </span>
                <span className="ad-muted">{fmt(l.balance)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(d.designs.length > 0 || d.documents.length > 0) && (
        <Section title="Oxirgi işlari">
          <ul className="ad-works">
            {[...d.designs.map((x) => ({ ...x, ic: LayoutTemplate, sub: x.kind })), ...d.documents.map((x) => ({ ...x, ic: FileText, sub: x.kind ? (KINDS[creationKind(x.kind, 'document')]?.label ?? x.kind) : 'Hujjat' }))]
              .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
              .slice(0, 12)
              .map((w) => (
                <li key={w.id}>
                  <w.ic size={15} />
                  <span className="ad-two">
                    <span>{w.name || 'Nomsiz'}</span>
                    <small>
                      {w.sub} · {ago(w.updatedAt)}
                    </small>
                  </span>
                </li>
              ))}
          </ul>
        </Section>
      )}

      {d.journey.length > 0 && (
        <Section title="Saytdagi yöli" sub="Röyxatdan ötgan brauzerdagi sahifalar">
          <ol className="ad-journey">
            {d.journey.flatMap((j, i) => {
              const newDay = i === 0 || new Date(j.at).toDateString() !== new Date(d.journey[i - 1].at).toDateString()
              const item = (
                <li key={i}>
                  <span className="ad-journey-t">{timeOnly(j.at)}</span>
                  <span className="ad-journey-p">
                    {pageLabel(j.path)}
                    {j.referrer && i === 0 && <small> ← {j.referrer}</small>}
                  </span>
                </li>
              )
              return newDay
                ? [
                    <li key={`d${i}`} className="ad-journey-day">
                      {dateTime(j.at).split(',')[0]}
                    </li>,
                    item,
                  ]
                : [item]
            })}
          </ol>
        </Section>
      )}

      {d.sessions.length > 0 && (
        <Section title="Kiriş sessiyalari">
          <ul className="ad-sessions">
            {d.sessions.map((x, i) => {
              const Ic = DEVICE_IC[x.device] ?? Laptop
              const live = !x.revokedAt && new Date(x.expiresAt) > new Date()
              return (
                <li key={i} title={x.userAgent ?? ''}>
                  <Ic size={16} />
                  <span className="ad-two">
                    <span>
                      {x.browser} · {x.os}
                    </span>
                    <small>
                      {x.ip ?? '—'} · {dateTime(x.createdAt)}
                    </small>
                  </span>
                  <span className={`ad-dot ${live ? 'on' : ''}`} title={live ? 'Faol' : 'Tugagan'} />
                </li>
              )
            })}
          </ul>
        </Section>
      )}
    </div>
  )
}

/** Everything this user made, all time: by kind (AI share) and the file tools they ran. */
export function Created({ c }) {
  return (
    <Section title="Yaratganlari" sub={c.total ? `Jami ${fmt(c.total)} ta · AI yozgani ${fmt(c.ai)} ta (öçirilganlari ham)` : 'Hali heç narsa yaratmagan'}>
      {c.kinds.length > 0 && (
        <div className="ad-ucreated">
          {c.kinds.map((x) => {
            const meta = KINDS[x.kind] ?? KINDS.boshqa
            const Icon = meta.icon
            return (
              <div key={x.kind} className="ad-ucreated-i" style={{ '--kc': meta.color }}>
                <span className="ad-kind-ic">
                  <Icon size={15} />
                </span>
                <span>{meta.label}</span>
                <b>{fmt(x.total)}</b>
                <small>{x.ai ? `AI ${fmt(x.ai)}` : ''}</small>
              </div>
            )
          })}
        </div>
      )}
      {c.toolsTotal > 0 && (
        <Row k="Fayl vositalari" v={`${fmt(c.toolsTotal)} marta: ${c.tools.slice(0, 5).map((x) => `${x.label} ${x.n}`).join(', ')}${c.tools.length > 5 ? ' …' : ''}`} />
      )}
    </Section>
  )
}

export function Section({ title, sub, children }) {
  return (
    <section className="ad-section">
      <h4>
        {title}
        {sub && <small>{sub}</small>}
      </h4>
      {children}
    </section>
  )
}

export function Row({ icon: Icon, k, v, copy }) {
  const [done, setDone] = useState(false)
  const text = copy === true ? v : copy
  return (
    <div className="ad-row">
      <span className="ad-row-k">
        {Icon && <Icon size={14} />}
        {k}
      </span>
      <span className="ad-row-v">
        {v || <span className="ad-muted">—</span>}
        {v && text && (
          <button
            className="ad-copy"
            onClick={() => navigator.clipboard.writeText(String(text)).then(() => (setDone(true), setTimeout(() => setDone(false), 1200)))}
            aria-label="Nusxa oliş"
          >
            {done ? <Check size={13} /> : <Copy size={13} />}
          </button>
        )}
      </span>
    </div>
  )
}

export function CopyId({ id }) {
  const [done, setDone] = useState(false)
  return (
    <button className="ad-id" onClick={() => navigator.clipboard.writeText(id).then(() => (setDone(true), setTimeout(() => setDone(false), 1200)))}>
      {id} {done ? <Check size={12} /> : <Copy size={12} />}
    </button>
  )
}

/** Profile values: timestamps (ms) read as dates, the rest as written. */
export function profileValue(k, v) {
  const ms = typeof v === 'number' ? v : /^\d{13}$/.test(v) ? Number(v) : 0
  if (ms > 1e12 && ms < 1e13) return dateTime(new Date(ms))
  if (k === 'updatedAt' && !Number.isNaN(Date.parse(v))) return dateTime(v)
  return String(v)
}

const ACTION_TABS = [
  { key: 'coins', label: 'Coin', icon: Coins },
  { key: 'message', label: 'Xabar', icon: MessageSquare },
  { key: 'access', label: 'Kiriş', icon: ShieldCheck },
]

/** What an admin can do with this account: coins, a personal message, block / sign out. */
export function Actions({ d, onDone }) {
  const u = d.user
  const [tab, setTab] = useState('coins')
  return (
    <section className="ad-actions">
      <div className="ad-actions-tabs" role="tablist">
        {ACTION_TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
            <t.icon size={15} />
            {t.label}
            {t.key === 'access' && u.blockedAt && <span className="ad-actions-dot" />}
          </button>
        ))}
      </div>
      <div className="ad-actions-body">
        {tab === 'coins' && <Grant u={u} onDone={onDone} />}
        {tab === 'message' && <Message u={u} sent={d.messages ?? []} onDone={onDone} />}
        {tab === 'access' && <Access u={u} sessions={d.sessions} onDone={onDone} />}
      </div>
    </section>
  )
}

/** Runs an admin action with a busy state and a one-line result. */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const run = async (fn, ok) => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await fn()
      setMsg({ ok: true, text: typeof ok === 'function' ? ok(r) : ok })
      return r
    } catch (err) {
      setMsg({ ok: false, text: err.message })
      return null
    } finally {
      setBusy(false)
    }
  }
  return { busy, msg, run, setMsg }
}

const QUICK = [10, 25, 50, 100, 500]

function Grant({ u, onDone }) {
  const [mode, setMode] = useState('give')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const { busy, msg, run } = useAction()
  const n = Math.abs(parseInt(amount, 10) || 0)
  const take = mode === 'take'
  const tooMuch = take && n > u.coins
  const submit = async (e) => {
    e.preventDefault()
    if (!n || tooMuch) return
    const r = await run(() => admin.grantCoins(u.id, take ? -n : n, note.trim()), (x) => `${take ? `−${fmt(n)}` : `+${fmt(n)}`} coin. Yangi balans: ${fmt(x.balance)} coin`)
    if (r) {
      setAmount('')
      setNote('')
      onDone()
    }
  }
  return (
    <form className="ad-grant" onSubmit={submit}>
      <div className="ad-grant-mode" role="radiogroup" aria-label="Amal">
        <button type="button" role="radio" aria-checked={!take} className={!take ? 'on give' : ''} onClick={() => setMode('give')}>
          <Plus size={15} /> Beriş
        </button>
        <button type="button" role="radio" aria-checked={take} className={take ? 'on take' : ''} onClick={() => setMode('take')}>
          <Minus size={15} /> Ayiriş
        </button>
        <span className="ad-grant-bal">
          Balans: <b>{fmt(u.coins)}</b>
        </span>
      </div>
      <div className="ad-grant-quick">
        {QUICK.map((q) => (
          <button type="button" key={q} className={n === q ? 'on' : ''} disabled={take && q > u.coins} onClick={() => setAmount(String(q))}>
            {take ? '−' : '+'}
            {q}
          </button>
        ))}
        {take && u.coins > 0 && (
          <button type="button" className={n === u.coins ? 'on' : ''} onClick={() => setAmount(String(u.coins))}>
            Hammasi
          </button>
        )}
      </div>
      <div className="ad-grant-row">
        <label className="ad-grant-amount">
          <span>{take ? '−' : '+'}</span>
          <input
            className="ad-input"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Miqdor"
            aria-label="Coin miqdori"
            aria-invalid={tooMuch}
          />
        </label>
        <input className="ad-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh (ixtiyoriy) — foydalanuvçi köradi" maxLength={200} />
      </div>
      <button className={`ad-btn ad-btn-block ${take ? 'ad-btn-bad' : 'ad-btn-accent'}`} disabled={busy || !n || tooMuch}>
        {busy ? <span className="ad-spin" /> : n ? (take ? `${fmt(n)} coin ayiriş` : `${fmt(n)} coin beriş`) : 'Miqdorni tanlang'}
      </button>
      {tooMuch && <p className="ad-error">Balansda faqat {fmt(u.coins)} coin bor</p>}
      {msg && <p className={msg.ok ? 'ad-success' : 'ad-error'}>{msg.text}</p>}
    </form>
  )
}

function Message({ u, sent, onDone }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const { busy, msg, run } = useAction()
  const ok = title.trim().length >= 2 && body.trim().length >= 2
  const submit = async (e) => {
    e.preventDefault()
    if (!ok) return
    const r = await run(() => admin.messageUser(u.id, { title: title.trim(), body: body.trim(), ...(link.trim() ? { link: link.trim() } : {}) }), 'Yuborildi: saytdagi bildirişnoma, telefon (push) va Telegram bot')
    if (r) {
      setTitle('')
      setBody('')
      setLink('')
      onDone()
    }
  }
  return (
    <>
      <form className="ad-msgform" onSubmit={submit}>
        <input className="ad-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sarlavha" maxLength={120} />
        <textarea className="ad-input ad-textarea" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Xabar matni" maxLength={1000} rows={4} />
        <input className="ad-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Havola (ixtiyoriy): https://… yoki #/…" maxLength={500} />
        <div className="ad-msgform-foot">
          <small className="ad-muted">{body.length}/1000</small>
          <button className="ad-btn ad-btn-accent" disabled={busy || !ok}>
            {busy ? <span className="ad-spin dark" /> : <Send size={15} />} Yuboriş
          </button>
        </div>
        {msg && <p className={msg.ok ? 'ad-success' : 'ad-error'}>{msg.text}</p>}
      </form>
      {sent.length > 0 && (
        <ul className="ad-sent">
          {sent.map((m) => (
            <li key={m.id}>
              <div>
                <b>{m.title}</b>
                <p>{m.body}</p>
              </div>
              <small title={m.read ? 'Öqilgan' : 'Hali öqilmagan'} className={m.read ? 'read' : ''}>
                {m.read ? <CheckCheck size={14} /> : <Check size={14} />} {ago(m.createdAt)}
              </small>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Access({ u, sessions, onDone }) {
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState(false)
  const { busy, msg, run } = useAction()
  const live = sessions.filter((x) => !x.revokedAt && new Date(x.expiresAt) > new Date()).length
  const isAdmin = u.role === 'admin'

  const block = async () => {
    const r = await run(() => admin.blockUser(u.id, reason.trim() || undefined), 'Bloklandi — barça qurilmalardan çiqarildi')
    if (r) {
      setConfirm(false)
      setReason('')
      onDone()
    }
  }
  const unblock = async () => (await run(() => admin.unblockUser(u.id), 'Blokdan çiqarildi — endi qayta kira oladi')) && onDone()
  const logout = async () => (await run(() => admin.logoutUser(u.id), (r) => (r.ended ? `${fmt(r.ended)} ta sessiya yopildi` : 'Faol sessiya yöq edi'))) && onDone()

  return (
    <div className="ad-access">
      {u.blockedAt ? (
        <div className="ad-access-card">
          <p>
            Bloklangan: <b>{dateTime(u.blockedAt)}</b>
            {u.blockedReason && (
              <>
                <br />
                Sabab: {u.blockedReason}
              </>
            )}
          </p>
          <button className="ad-btn ad-btn-accent ad-btn-block" onClick={unblock} disabled={busy}>
            {busy ? <span className="ad-spin dark" /> : <ShieldCheck size={16} />} Blokdan çiqariş
          </button>
        </div>
      ) : (
        <div className="ad-access-card">
          <p className="ad-muted">Bloklangan hisob kira olmaydi, barça qurilmalardagi sessiyalari darhol yopiladi. Fayllari va coinlari saqlanib qoladi.</p>
          <input className="ad-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Sabab (ixtiyoriy) — foydalanuvçi köradi" maxLength={300} disabled={isAdmin} />
          {confirm ? (
            <div className="ad-access-confirm">
              <span>Rostdan bloklansinmi?</span>
              <button className="ad-btn" onClick={() => setConfirm(false)} disabled={busy}>
                Yöq
              </button>
              <button className="ad-btn ad-btn-bad" onClick={block} disabled={busy}>
                {busy ? <span className="ad-spin" /> : <Ban size={15} />} Ha, bloklaş
              </button>
            </div>
          ) : (
            <button className="ad-btn ad-btn-bad ad-btn-block" onClick={() => setConfirm(true)} disabled={isAdmin}>
              <Ban size={16} /> {isAdmin ? 'Admin hisobini bloklab bölmaydi' : 'Bloklaş'}
            </button>
          )}
        </div>
      )}
      <div className="ad-access-row">
        <div>
          <b>Barça qurilmalardan çiqariş</b>
          <small>{live ? `${fmt(live)} ta faol sessiya` : 'Faol sessiya yöq'} · qayta kira oladi</small>
        </div>
        <button className="ad-btn" onClick={logout} disabled={busy || !live}>
          <LogOut size={15} /> Çiqariş
        </button>
      </div>
      {msg && <p className={msg.ok ? 'ad-success' : 'ad-error'}>{msg.text}</p>}
    </div>
  )
}
