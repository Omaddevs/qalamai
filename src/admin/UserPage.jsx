// Full page of one account (#users/<id>): everything the panel knows about it and every action
// on it. Left: actions and contact / sign-up / profile facts; right: tabs with the long lists.
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CheckCheck,
  Coins,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Gift,
  Globe,
  History,
  Laptop,
  LayoutTemplate,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { admin } from './api.js'
import { DEVICE, METHOD, REASON, SOURCE, ago, countryName, dateTime, fmt, pageLabel, timeOnly } from './format.js'
import { Avatar, ErrorBox, Flag, MethodDot, RefreshButton, useLoad } from './parts.jsx'
import { KINDS } from './kinds.jsx'
import { Actions, CopyId, Created, DEVICE_IC, PROFILE, PROFILE_SKIP, Row, Section, profileValue } from './UserDrawer.jsx'
import { creationKind } from '../../shared/creations.js'

const PAY_STATUS = { pending: 'Kutilmoqda', approved: 'Tasdiqlangan', rejected: 'Rad etilgan', cancelled: 'Öçirilgan' }
const PAY_TONE = { pending: 'gold', approved: 'ok', rejected: 'danger', cancelled: 'muted' }
const TOPICS = { question: 'Savol', partnership: 'Hamkorlik', complaint: 'Şikoyat', idea: 'Taklif', support: 'Texnik yordam', payment: 'Tölov' }
const ORIG_KIND = { plagiarism: 'Plagiat', ai: 'AI detektor', humanize: 'Humanizer' }
const ORIG_STATUS = { queued: 'Navbatda', running: 'Işlanmoqda', done: 'Tayyor', failed: 'Xato' }

const back = () => {
  window.location.hash = 'users'
}

export default function UserPage({ id }) {
  const { data, error, busy, reload } = useLoad(() => admin.user(id, true), [id])

  useEffect(() => {
    window.scrollTo({ top: 0 })
    const onKey = (e) => e.key === 'Escape' && !e.target.closest?.('input, textarea') && back()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id])

  return (
    <div className="ad-page ad-upage">
      <div className="ad-upage-top">
        <button className="ad-btn" onClick={back}>
          <ArrowLeft size={16} /> Foydalanuvçilar
        </button>
        <RefreshButton onClick={reload} busy={busy} />
      </div>
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <div className="ad-card ad-sk ad-sk-chart" />
      ) : (
        <Body d={data} reload={reload} />
      )}
    </div>
  )
}

function Body({ d, reload }) {
  const u = d.user
  const blocked = Boolean(u.blockedAt)
  const lastSession = d.sessions[0]
  const works = d.counts.designs + d.counts.documents
  return (
    <>
      <section className="ad-card ad-uhero">
        <Avatar u={u} size={84} />
        <div className="ad-uhero-main">
          <NameEdit u={u} onDone={reload} />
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
            <span className={`ad-badge ${Date.now() - new Date(u.lastSeenAt) < 15 * 60_000 ? 'ok' : 'muted'}`}>Faol: {ago(u.lastSeenAt)}</span>
          </div>
          <div className="ad-uhero-contacts">
            {u.email && <ContactChip icon={Mail} text={u.email} href={`mailto:${u.email}`} />}
            {u.phone && <ContactChip icon={Phone} text={`${u.phone}${u.phoneVerifiedAt ? ' ✓' : ''}`} href={`tel:${u.phone}`} copy={u.phone} />}
            {u.telegramUsername && <ContactChip icon={Send} text={`@${u.telegramUsername}`} href={`https://t.me/${u.telegramUsername}`} />}
            <CopyId id={u.id} />
          </div>
        </div>
        <ExportButton d={d} />
      </section>

      {blocked && (
        <div className="ad-blocked-banner ad-upage-banner" role="status">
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

      <div className="ad-ustats">
        <Stat label="Coin balansi" value={fmt(u.coins)} icon={Coins} accent />
        <Stat label="Tölagan" value={`${fmt(d.paid?.amount ?? 0)} söm`} sub={d.paid?.count ? `${d.paid.count} ta tölov · ${fmt(d.paid.coins)} coin` : 'Tölov yöq'} icon={CreditCard} />
        <Stat label="Yaratgan" value={fmt(d.created?.total ?? works)} sub={d.created?.ai ? `AI ${fmt(d.created.ai)} ta` : null} icon={Sparkles} />
        <Stat label="Dizayn / hujjat" value={`${fmt(d.counts.designs)} / ${fmt(d.counts.documents)}`} sub={`${fmt(d.counts.files)} ta fayl`} icon={LayoutTemplate} />
        <Stat label="Taklif qilgan" value={fmt(d.referrals?.invited.length ?? 0)} sub="döst" icon={Gift} />
        <Stat label="Oxirgi qurilma" value={lastSession ? `${lastSession.browser}` : '—'} sub={lastSession ? `${lastSession.os} · ${ago(lastSession.createdAt)}` : null} icon={Laptop} />
      </div>

      <div className="ad-ugrid">
        <aside className="ad-ugrid-side">
          <Actions d={d} onDone={reload} />
          <Facts d={d} />
        </aside>
        <Tabs d={d} reload={reload} />
      </div>
    </>
  )
}

function Stat({ label, value, sub, icon: Icon, accent }) {
  return (
    <div className={`ad-card ad-ustat ${accent ? 'accent' : ''}`}>
      <span className="ad-ustat-k">
        <Icon size={15} /> {label}
      </span>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  )
}

function ContactChip({ icon: Icon, text, href, copy }) {
  const [done, setDone] = useState(false)
  return (
    <span className="ad-uchip">
      <Icon size={14} />
      <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
        {text}
      </a>
      <button
        onClick={() => navigator.clipboard.writeText(copy ?? text).then(() => (setDone(true), setTimeout(() => setDone(false), 1200)))}
        aria-label="Nusxa oliş"
        title="Nusxa oliş"
      >
        {done ? <Check size={12} /> : <Copy12 />}
      </button>
    </span>
  )
}
const Copy12 = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

function NameEdit({ u, onDone }) {
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(u.name)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => setName(u.name), [u.name])
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await admin.renameUser(u.id, name)
      setEdit(false)
      onDone()
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  if (!edit)
    return (
      <h2 className="ad-uname">
        {u.name || <span className="ad-muted">Ismsiz foydalanuvçi</span>}
        <button className="ad-icon" onClick={() => setEdit(true)} aria-label="Ismni tahrirlaş" title="Ismni tahrirlaş">
          <Pencil size={15} />
        </button>
      </h2>
    )
  return (
    <form className="ad-uname-edit" onSubmit={save}>
      <input className="ad-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus placeholder="Ism familiya" />
      <button className="ad-btn ad-btn-accent" disabled={busy}>
        {busy ? <span className="ad-spin" /> : <Check size={16} />} Saqlaş
      </button>
      <button type="button" className="ad-icon" onClick={() => (setEdit(false), setName(u.name))} aria-label="Bekor qiliş">
        <X size={16} />
      </button>
      {err && <p className="ad-error">{err}</p>}
    </form>
  )
}

/** Downloads everything on this page as one JSON file (for a complaint, a refund, a report). */
function ExportButton({ d }) {
  const save = async () => {
    const { saveBlob } = await import('../lib/saveFile.js')
    const name = (d.user.name || d.user.id).replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)
    await saveBlob(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }), `qalamai-user-${name}.json`)
  }
  return (
    <button className="ad-btn ad-uhero-export" onClick={save} title="Barça maʼlumotni JSON qilib yuklab oliş">
      <Download size={15} /> Yuklab oliş
    </button>
  )
}

function Facts({ d }) {
  const u = d.user
  const s = u.signup
  const DevIc = DEVICE_IC[s.device] ?? Laptop
  const profile = Object.entries(u.profile ?? {}).filter(([k, v]) => v && typeof v !== 'object' && !PROFILE_SKIP.has(k) && !(k === 'uniId' && v === 'other'))
  return (
    <div className="ad-card ad-ufacts">
      <Section title="Bağlanış">
        <Row icon={Mail} k="Email" v={u.email} copy />
        <Row icon={Phone} k="Telefon" v={u.phone && `${u.phone}${u.phoneVerifiedAt ? ' ✓' : ''}`} copy={u.phone} />
        <Row icon={Send} k="Telegram" v={u.telegramUsername ? <a href={`https://t.me/${u.telegramUsername}`} target="_blank" rel="noreferrer">@{u.telegramUsername}</a> : u.telegramId ? `ID ${u.telegramId}` : null} />
        <Row k="Kiriş usullari" v={[u.linked.google && 'Google', u.linked.telegram && 'Telegram', u.linked.password && 'Parol'].filter(Boolean).join(', ') || '—'} />
        <Row k="Push (telefon)" v={d.pushDevices ? `${d.pushDevices} ta qurilma` : 'Ulanmagan'} />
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
        {d.referrals?.invitedBy && <Row icon={Gift} k="Taklif qilgan" v={<a href={`#users/${d.referrals.invitedBy.id}`}>{d.referrals.invitedBy.name || d.referrals.invitedBy.email || d.referrals.invitedBy.id}</a>} />}
        {d.promo && <Row k="Promokod" v={`${d.promo.code}${d.promo.partner ? ` (${d.promo.partner})` : ''} · ${d.promo.choice === 'coins' ? `${d.promo.coins} coin` : `${d.promo.discount}% çegirma`}`} />}
      </Section>

      {profile.length > 0 && (
        <Section title="Titul profili">
          {profile.map(([k, v]) => (
            <Row key={k} k={PROFILE[k] ?? k} v={profileValue(k, v)} />
          ))}
        </Section>
      )}

      {d.bots?.length > 0 && (
        <Section title="Telegram bot">
          {d.bots.map((b) => (
            <Row key={b.telegramId} icon={Bot} k={b.username ? `@${b.username}` : b.firstName || b.telegramId} v={b.blockedAt ? <span className="ad-bad-text">Botni bloklagan</span> : `Faol · ${ago(b.lastSeenAt)}`} />
          ))}
        </Section>
      )}

      {d.bio.length > 0 && (
        <Section title="Link in Bio">
          {d.bio.map((b) => (
            <Row key={b.slug} k={`/b/${b.slug}`} v={`${fmt(b.views)} köriş`} />
          ))}
        </Section>
      )}
    </div>
  )
}

function Tabs({ d, reload }) {
  const tabs = [
    { key: 'overview', label: 'Umumiy', icon: Sparkles },
    { key: 'works', label: 'Işlari', icon: LayoutTemplate, n: d.counts.designs + d.counts.documents },
    { key: 'coins', label: 'Coin tarixi', icon: Coins, n: d.ledger.length },
    { key: 'payments', label: 'Tölovlar', icon: CreditCard, n: d.payments?.length },
    { key: 'messages', label: 'Xabarlar', icon: MessageSquare, n: (d.support?.length ?? 0) + d.messages.length },
    { key: 'activity', label: 'Faollik', icon: History, n: d.sessions.length },
    { key: 'referrals', label: 'Takliflar', icon: Gift, n: d.referrals?.invited.length },
    { key: 'originality', label: 'Originallik', icon: ShieldCheck, n: d.originality?.length },
  ]
  const [tab, setTab] = useState(() => sessionStorage.getItem('qalam.admin.userTab') || 'overview')
  const pick = (k) => (setTab(k), sessionStorage.setItem('qalam.admin.userTab', k))
  return (
    <section className="ad-card ad-utabs">
      <div className="ad-utabs-head" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => pick(t.key)}>
            <t.icon size={15} />
            {t.label}
            {t.n > 0 && <span className="ad-utabs-n">{t.n > 999 ? '999+' : t.n}</span>}
          </button>
        ))}
      </div>
      <div className="ad-utabs-body">
        {tab === 'overview' && <Overview d={d} />}
        {tab === 'works' && <Works d={d} />}
        {tab === 'coins' && <Ledger d={d} />}
        {tab === 'payments' && <Payments d={d} />}
        {tab === 'messages' && <Messages d={d} />}
        {tab === 'activity' && <Activity d={d} reload={reload} />}
        {tab === 'referrals' && <Referrals d={d} />}
        {tab === 'originality' && <Originality d={d} />}
      </div>
    </section>
  )
}

const Empty = ({ children }) => <p className="ad-uempty">{children}</p>

function Overview({ d }) {
  const t = d.coinTotals ?? {}
  const sum = (r, k) => t[r]?.[k] ?? 0
  const recent = workItems(d).slice(0, 8)
  return (
    <div className="ad-uover">
      {d.created && <Created c={d.created} />}
      <Section title="Coin hisobi" sub="Hamma vaqt uçun">
        <div className="ad-ucoins">
          <div>
            <small>Sovğa / bonus</small>
            <b className="plus">+{fmt(sum('signup', 'plus') + sum('promo', 'plus') + sum('referral', 'plus'))}</b>
          </div>
          <div>
            <small>Sotib olgan</small>
            <b className="plus">+{fmt(sum('purchase', 'plus'))}</b>
          </div>
          <div>
            <small>Admin bergan / olgan</small>
            <b>
              +{fmt(sum('grant', 'plus'))} / {fmt(sum('grant', 'minus'))}
            </b>
          </div>
          <div>
            <small>Sarflagan</small>
            <b className="minus">{fmt(sum('spend', 'minus') + sum('refund', 'plus'))}</b>
          </div>
        </div>
      </Section>
      <Section title="Oxirgi işlari">{recent.length ? <WorkList items={recent} /> : <Empty>Hali heç narsa yaratmagan</Empty>}</Section>
    </div>
  )
}

function workItems(d) {
  return [
    ...d.designs.map((x) => ({ ...x, ic: LayoutTemplate, type: 'Dizayn', sub: x.kind ? (KINDS[creationKind(x.kind, 'design')]?.label ?? x.kind) : 'Taqdimot' })),
    ...d.documents.map((x) => ({ ...x, ic: FileText, type: 'Hujjat', sub: x.kind ? (KINDS[creationKind(x.kind, 'document')]?.label ?? x.kind) : 'Hujjat' })),
  ].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
}

function WorkList({ items }) {
  return (
    <ul className="ad-works ad-uworks">
      {items.map((w) => (
        <li key={w.id}>
          <w.ic size={15} />
          <span className="ad-two">
            <span>{w.name || 'Nomsiz'}</span>
            <small>
              {w.sub} · yaratilgan {dateTime(w.createdAt)}
            </small>
          </span>
          <span className="ad-muted ad-nowrap">{ago(w.updatedAt)}</span>
        </li>
      ))}
    </ul>
  )
}

function Works({ d }) {
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const all = useMemo(() => workItems(d), [d])
  const items = all.filter((w) => (!type || w.type === type) && (!q.trim() || `${w.name} ${w.sub}`.toLowerCase().includes(q.trim().toLowerCase())))
  return (
    <>
      <div className="ad-utools">
        <label className="ad-search">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nomi yoki turi böyiça qidiriş" />
        </label>
        <select className="ad-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Turi">
          <option value="">Hammasi ({all.length})</option>
          <option value="Dizayn">Dizaynlar ({d.designs.length})</option>
          <option value="Hujjat">Hujjatlar ({d.documents.length})</option>
        </select>
      </div>
      {items.length ? <WorkList items={items} /> : <Empty>{all.length ? 'Heç narsa topilmadi' : 'Hali heç narsa yaratmagan'}</Empty>}
      {(d.counts.designs > d.designs.length || d.counts.documents > d.documents.length) && <p className="ad-muted ad-unote">Oxirgi 200 tasi körsatilgan</p>}
    </>
  )
}

function Ledger({ d }) {
  const [reason, setReason] = useState('')
  const reasons = [...new Set(d.ledger.map((l) => l.reason))]
  const items = d.ledger.filter((l) => !reason || l.reason === reason)
  if (!d.ledger.length) return <Empty>Coin harakati yöq</Empty>
  return (
    <>
      <div className="ad-utools">
        <select className="ad-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Sabab">
          <option value="">Barça harakatlar ({d.ledger.length})</option>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {REASON[r] ?? r}
            </option>
          ))}
        </select>
      </div>
      <ul className="ad-ledger">
        {items.map((l, i) => (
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
            <span className="ad-muted" title="Balans">
              {fmt(l.balance)}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

function Payments({ d }) {
  if (!d.payments?.length) return <Empty>Tölov qilmagan</Empty>
  return (
    <div className="ad-table-wrap">
      <table className="ad-table">
        <thead>
          <tr>
            <th>Sana</th>
            <th className="num">Coin</th>
            <th className="num">Summa</th>
            <th>Karta</th>
            <th>Holati</th>
          </tr>
        </thead>
        <tbody>
          {d.payments.map((p) => (
            <tr key={p.id} onClick={() => (window.location.hash = 'payments')} title="Tölovlar bölimida oçiş">
              <td>
                <div className="ad-two">
                  <span>{dateTime(p.createdAt)}</span>
                  {p.reason && <small>{p.reason}</small>}
                </div>
              </td>
              <td className="num">
                <b>{fmt(p.coins)}</b>
              </td>
              <td className="num">
                {fmt(p.amount)} söm{p.discount ? <small className="ad-muted"> −{p.discount}%</small> : null}
              </td>
              <td>{p.method?.toUpperCase()}</td>
              <td>
                <span className={`ad-badge ${PAY_TONE[p.status] ?? ''}`}>{PAY_STATUS[p.status] ?? p.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Messages({ d }) {
  return (
    <div className="ad-umsgs">
      <Section title="QalamChat" sub="Foydalanuvçi yozgan xabarlar">
        {d.support?.length ? (
          <ul className="ad-uchat">
            {d.support.map((m) => (
              <li key={m.id}>
                <div className="ad-uchat-q">
                  <span className="ad-badge muted">{TOPICS[m.topic] ?? m.topic}</span>
                  <small>{dateTime(m.createdAt)}</small>
                  <span className={`ad-badge ${m.status === 'new' ? 'gold' : 'ok'}`}>{m.status === 'new' ? 'Yangi' : 'Javob berilgan'}</span>
                </div>
                <p>{m.message}</p>
                {m.reply && (
                  <div className="ad-uchat-a">
                    <small>Javob · {dateTime(m.repliedAt)}</small>
                    <p>{m.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>QalamChat’ga yozmagan</Empty>
        )}
        {d.support?.some((m) => m.status === 'new') && (
          <a className="ad-btn" href="#chat">
            <ExternalLink size={15} /> ChatBot bölimida javob beriş
          </a>
        )}
      </Section>
      <Section title="Siz yuborgan xabarlar">
        {d.messages.length ? (
          <ul className="ad-sent">
            {d.messages.map((m) => (
              <li key={m.id}>
                <div>
                  <b>{m.title}</b>
                  <p>{m.body}</p>
                </div>
                <small title={m.read ? 'Öqilgan' : 'Hali öqilmagan'} className={m.read ? 'read' : ''}>
                  {m.read ? <CheckCheck size={14} /> : <Check size={14} />} {dateTime(m.createdAt)}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Hali xabar yuborilmagan — çapdagi «Xabar» bölimidan yozing</Empty>
        )}
      </Section>
    </div>
  )
}

function Activity({ d, reload }) {
  const [busy, setBusy] = useState(null)
  const end = async (sid) => {
    setBusy(sid)
    try {
      await admin.endSession(d.user.id, sid)
      reload()
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="ad-uact">
      <Section title="Kiriş sessiyalari" sub="Qaysi qurilmalardan kirgan">
        {d.sessions.length ? (
          <ul className="ad-sessions">
            {d.sessions.map((x) => {
              const Ic = DEVICE_IC[x.device] ?? Laptop
              const live = !x.revokedAt && new Date(x.expiresAt) > new Date()
              return (
                <li key={x.id} title={x.userAgent ?? ''}>
                  <Ic size={16} />
                  <span className="ad-two">
                    <span>
                      {x.browser} · {x.os}
                    </span>
                    <small>
                      {x.ip ?? '—'} · {dateTime(x.createdAt)}
                      {live ? ` · ${dateTime(x.expiresAt)} gaça amal qiladi` : ' · tugagan'}
                    </small>
                  </span>
                  {live ? (
                    <button className="ad-btn ad-btn-sm" onClick={() => end(x.id)} disabled={busy === x.id}>
                      {busy === x.id ? <span className="ad-spin" /> : 'Yopiş'}
                    </button>
                  ) : (
                    <span className="ad-dot" title="Tugagan" />
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty>Sessiya yöq</Empty>
        )}
      </Section>
      <Section title="Saytdagi yöli" sub="Röyxatdan ötgan brauzerdagi sahifalar">
        {d.journey.length ? (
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
        ) : (
          <Empty>Maʼlumot yöq</Empty>
        )}
      </Section>
    </div>
  )
}

function Referrals({ d }) {
  const r = d.referrals
  return (
    <>
      {r?.invitedBy && (
        <p className="ad-unote">
          Buni <a href={`#users/${r.invitedBy.id}`}>{r.invitedBy.name || r.invitedBy.email || r.invitedBy.id}</a> taklif qilgan ({dateTime(r.invitedBy.createdAt)}).
        </p>
      )}
      {r?.invited.length ? (
        <ul className="ad-works">
          {r.invited.map((f) => (
            <li key={f.id}>
              <Gift size={15} />
              <span className="ad-two">
                <a href={`#users/${f.id}`}>{f.name || 'Ismsiz'}</a>
                <small>
                  {f.email || f.phone || f.id} · {dateTime(f.createdAt)}
                </small>
              </span>
              <span className={`ad-badge ${f.status === 'rewarded' ? 'ok' : 'muted'}`}>{f.status === 'rewarded' ? `+${f.coins} coin` : 'Bonussiz'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Hali heç kimni taklif qilmagan</Empty>
      )}
    </>
  )
}

function Originality({ d }) {
  if (!d.originality?.length) return <Empty>Originallik tekşiruvlari yöq</Empty>
  return (
    <ul className="ad-works">
      {d.originality.map((o) => (
        <li key={o.id}>
          <ShieldCheck size={15} />
          <span className="ad-two">
            <span>{o.title || 'Nomsiz matn'}</span>
            <small>
              {ORIG_KIND[o.kind] ?? o.kind} · {fmt(o.words)} söz · {dateTime(o.createdAt)}
              {o.cost ? ` · ${o.cost} coin` : ' · bepul'}
            </small>
          </span>
          <span className={`ad-badge ${o.status === 'failed' ? 'danger' : o.status === 'done' ? 'ok' : 'muted'}`}>{o.status === 'done' && o.score != null ? `${o.score}%` : (ORIG_STATUS[o.status] ?? o.status)}</span>
        </li>
      ))}
    </ul>
  )
}
