// Tölovlar: coin purchases paid by card transfer. Each one comes with the buyer's receipt, read by the
// AI check (server/src/modules/payments/check.js: the sum, our card, the date, a reused receipt…). The
// team approves by TYPING the söm that arrived on the card (less than ordered → the coins that sum
// buys) or rejects with a reason the buyer sees. A fully matching receipt may be approved by the AI
// within the limits set here («AI tekşiruvi»); those come marked 🤖 and can be undone. On top: the
// HUMO / UZCARD / VISA cards buyers are shown.
import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, Ban, Banknote, Bot, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, Coins, CreditCard, ExternalLink, FileText, Inbox, Pencil, RefreshCw, Search, Send,
  Trash2, X, XCircle,
} from 'lucide-react'
import { coinsForSom } from '../../shared/coins.js'
import { admin, apiUrl } from './api.js'
import { NEW_PAYMENT } from './alerts.jsx'
import { ago, dateOnly, fmt, timeOnly } from './format.js'
import { Avatar, ErrorBox, Kpi, PageHead, RefreshButton, Segmented, useLoad } from './parts.jsx'
import UserDrawer from './UserDrawer.jsx'

const LIMIT = 20
const METHODS = ['humo', 'uzcard', 'visa']
const STATUS = { pending: 'Kutilmoqda', approved: 'Tasdiqlangan', rejected: 'Rad etilgan', cancelled: 'Öçirilgan' }
const STATUS_ICON = { pending: Clock, approved: CheckCircle2, rejected: XCircle, cancelled: Ban }
const REASONS = ['Pul tuşmagan', 'Çekdagi summa mos emas', 'Çek önqib bölmaydi yoki notöğri', 'Bu çek avval işlatilgan']
const groups = (n) => (n ?? '').replace(/(\d{4})(?=\d)/g, '$1 ')
const LEVEL_ICON = { ok: CheckCircle2, warn: AlertTriangle, bad: XCircle }
const FLAG_ORDER = { amount: 0, card: 1, status: 2, date: 3, dupe: 4, edit: 5, name: 6, receipt: 7, currency: 8, confidence: 9 }
/** The AI read a fully paid receipt with nothing red: its sum may be taken. */
const aiSure = (p) => p.check?.state === 'done' && ['exact', 'enough'].includes(p.check.verdict) && !p.check.flags?.some((f) => f.level === 'bad')
/** What approving with `paid` söm credits (the server decides the same way). */
const planFor = (p, paid) => (!paid ? null : paid >= p.amount ? { coins: p.coins, partial: false } : { coins: coinsForSom(paid, p.discount ?? 0), partial: true })
const digitsOnly = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0

/** Tells the sidebar badge to recount waiting payments. */
export const PAYMENTS_CHANGED = 'qalam-admin-payments'

export default function PaymentsPage() {
  const [status, setStatus] = useState('pending')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [user, setUser] = useState(null)
  const [viewer, setViewer] = useState(null)
  const [local, setLocal] = useState({}) // id → { status, reason } decided here before the list reloads

  useEffect(() => {
    const id = setTimeout(() => (setQuery(q), setPage(1)), 300)
    return () => clearTimeout(id)
  }, [q])
  const params = useMemo(() => ({ status, q: query, page, limit: LIMIT }), [status, query, page])
  const { data, error, busy, reload } = useLoad(() => admin.payments(params), [params])
  // a new receipt / donation announced by the panel shows up here without a tap
  useEffect(() => {
    window.addEventListener(NEW_PAYMENT, reload)
    return () => window.removeEventListener(NEW_PAYMENT, reload)
  })
  useEffect(() => setLocal({}), [data])
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1
  const decided = Object.keys(local).length

  const decide = async (p, action, reason, notify, paid) => {
    if (action === 'recheck') {
      const res = await admin.recheckPayment(p.id)
      setLocal((x) => ({ ...x, [p.id]: { ...(x[p.id] ?? {}), check: res.check } }))
      return res
    }
    const res =
      action === 'approve' ? await admin.approvePayment(p.id, paid) : action === 'cancel' ? await admin.cancelPayment(p.id, reason, notify) : await admin.rejectPayment(p.id, reason)
    setLocal((x) => ({
      ...x,
      [p.id]: {
        status: res.status,
        reason: res.reason ?? null,
        balance: res.balance,
        ...(action === 'cancel' ? { revertedCoins: res.revertedCoins } : {}),
        ...(action === 'approve' ? { coins: res.coins, amount: res.amount, pack: res.pack, ordered: res.ordered, paid: res.paid, decidedBy: res.decidedBy } : {}),
      },
    }))
    window.dispatchEvent(new Event(PAYMENTS_CHANGED))
    return res
  }

  return (
    <div className="ad-page">
      <PageHead title="Tölovlar" sub="Karta orqali coin xaridlari: çekni AI öqiydi, siz kartaga tuşgan summani yozib tasdiqlaysiz — coinlar şunda hisobga tuşadi">
        <RefreshButton onClick={reload} busy={busy} />
      </PageHead>

      <div className="ad-kpis">
        <Kpi accent icon={Clock} label="Tekşiruv kutmoqda" value={data ? fmt(Math.max(0, data.counts.pending - decided)) : '—'} foot={data ? `${fmt(data.amounts.pending)} söm` : ' '} />
        <Kpi icon={Banknote} label="Bugun tasdiqlangan" value={data ? `${fmt(data.today.som)} söm` : '—'} foot={data ? `${fmt(data.today.n)} ta tölov · ${fmt(data.today.coins)} coin` : ' '} />
        <Kpi icon={CheckCircle2} label="Jami tuşum" value={data ? `${fmt(data.amounts.approved)} söm` : '—'} foot={data ? `${fmt(data.counts.approved)} ta tölov` : ' '} />
        <Kpi icon={Coins} label="Sotilgan coin" value={data ? fmt(data.coinsSold) : '—'} foot={data ? `${fmt(data.counts.rejected)} ta rad etilgan` : ' '} />
      </div>

      <CheckPanel />
      <CardsPanel />

      <section className="ad-card ad-pay">
        <div className="ad-card-head ad-users-head">
          <div>
            <h2>Çeklar</h2>
            <p>{data ? `${fmt(data.total)} ta topildi` : 'Yuklanmoqda…'}</p>
          </div>
          <div className="ad-users-tools">
            <label className="ad-search">
              <Search size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, telefon, email, izoh yoki ID" />
            </label>
          </div>
        </div>
        <div className="ad-chips">
          <Segmented
            key={data ? `${data.counts.pending}-${data.counts.approved}-${data.counts.rejected}` : 'loading'}
            value={status}
            onChange={(v) => (setStatus(v), setPage(1))}
            options={[
              { value: 'pending', label: `Kutilmoqda${data ? ` · ${fmt(data.counts.pending)}` : ''}` },
              { value: 'approved', label: `Tasdiqlangan${data ? ` · ${fmt(data.counts.approved)}` : ''}` },
              { value: 'rejected', label: `Rad etilgan${data ? ` · ${fmt(data.counts.rejected)}` : ''}` },
              { value: 'cancelled', label: `Öçirilgan${data ? ` · ${fmt(data.counts.cancelled ?? 0)}` : ''}` },
              { value: 'all', label: 'Hammasi' },
            ]}
          />
        </div>

        {error && !data ? (
          <ErrorBox error={error} onRetry={reload} />
        ) : (
          <div className={`ad-pay-list ${busy ? 'is-busy' : ''}`}>
            {data?.items.map((p) => (
              <Payment key={p.id} p={{ ...p, ...(local[p.id] ?? {}) }} onDecide={decide} onUser={setUser} onView={setViewer} />
            ))}
            {data && !data.items.length && (
              <div className="ad-chat-empty">
                <Inbox size={28} strokeWidth={1.6} />
                <b>{status === 'pending' ? 'Tekşiriladigan çek yöq' : 'Tölov topilmadi'}</b>
                <span>{status === 'pending' ? 'Hammasi körib çiqilgan — zör!' : 'Filtrni özgartirib köring'}</span>
              </div>
            )}
            {!data && Array.from({ length: 3 }, (_, i) => <div key={i} className="ad-card ad-sk ad-chat-sk" />)}
          </div>
        )}

        {data && data.total > LIMIT && (
          <div className="ad-pager">
            <span>
              {fmt((page - 1) * LIMIT + 1)}–{fmt(Math.min(page * LIMIT, data.total))} / {fmt(data.total)}
            </span>
            <button className="ad-icon ad-icon-line" disabled={page <= 1} onClick={() => setPage((x) => x - 1)} aria-label="Oldingi">
              <ChevronLeft size={16} />
            </button>
            <span className="ad-pager-n">
              {page} / {pages}
            </span>
            <button className="ad-icon ad-icon-line" disabled={page >= pages} onClick={() => setPage((x) => x + 1)} aria-label="Keyingi">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </section>
      {user && <UserDrawer id={user} onClose={() => setUser(null)} onChanged={reload} />}
      {viewer && <ReceiptViewer p={viewer} onClose={() => setViewer(null)} onDecide={decide} />}
    </div>
  )
}

/* ───────── one payment ───────── */

function StatusIcon({ s, size }) {
  const Icon = STATUS_ICON[s] ?? Clock
  return <Icon size={size} />
}

function Receipt({ p, onView }) {
  const url = apiUrl(p.receipt.url)
  const image = p.receipt.mime.startsWith('image/') && !p.receipt.mime.includes('heic')
  return (
    <button className="ad-pay-receipt" onClick={() => onView(p)} title="Çekni kattalaştiriş">
      {image ? (
        <img src={url} alt="Çek" loading="lazy" />
      ) : (
        <span className="ad-pay-receipt-file">
          <FileText size={26} />
          {p.receipt.mime.includes('pdf') ? 'PDF' : 'HEIC'}
        </span>
      )}
      <span className="ad-pay-receipt-zoom">Körish</span>
    </button>
  )
}

/** The AI check: what it read and every mismatch, green / yellow / red. */
function CheckBox({ p, onDecide }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const c = p.check
  if (!c || c.state === 'off') return null
  const recheck = async () => {
    setBusy(true)
    setErr(null)
    try {
      await onDecide(p, 'recheck')
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  const again = p.status === 'pending' && (
    <button className="ad-pay-check-again" onClick={recheck} disabled={busy} title="AI çekni qaytadan öqiydi (avto-tasdiqlamaydi)">
      <RefreshCw size={13} className={busy ? 'ad-spin' : ''} /> {busy ? 'Öqilmoqda…' : 'Qayta tekşiriş'}
    </button>
  )
  if (c.state === 'error') {
    return (
      <div className="ad-pay-check lv-warn">
        <div className="ad-pay-check-head">
          <Bot size={15} /> <b>AI tekşiruvi</b> <span>{c.error} — çekni özingiz tekşiring</span>
          {again}
        </div>
        {err && <p className="ad-pay-err">{err}</p>}
      </div>
    )
  }
  const flags = [...(c.flags ?? [])].sort((x, y) => (FLAG_ORDER[x.k] ?? 9) - (FLAG_ORDER[y.k] ?? 9))
  const level = flags.some((f) => f.level === 'bad') ? 'bad' : flags.some((f) => f.level === 'warn') ? 'warn' : 'ok'
  const r = c.read ?? {}
  return (
    <div className={`ad-pay-check lv-${level}`}>
      <div className="ad-pay-check-head">
        <Bot size={15} /> <b>AI tekşiruvi</b>
        <span>{level === 'ok' ? 'hammasi mos' : level === 'warn' ? 'qisman mos — diqqat bilan tekşiring' : 'DIQQAT: mos kelmagan joylar bor'}</span>
        {again}
      </div>
      <ul className="ad-pay-check-flags">
        {flags.map((f) => {
          const Icon = LEVEL_ICON[f.level] ?? AlertTriangle
          return (
            <li key={f.k} className={`lv-${f.level}`}>
              <Icon size={14} /> {f.text}
            </li>
          )
        })}
      </ul>
      {p.status === 'pending' && c.auto && !c.auto.ok && c.auto.why?.length > 0 && level !== 'bad' && <p className="ad-pay-check-why">Avto-tasdiqlanmadi: {c.auto.why.join(' · ')}</p>}
      <p className="ad-pay-check-read">
        {[r.app, r.senderName && `yuboruvçi: ${r.senderName}`, r.senderCard && `karta: ${r.senderCard}`, r.txId && `tranzaksiya: ${r.txId}`, r.fee ? `komissiya: ${fmt(r.fee)}` : null].filter(Boolean).join(' · ')}
      </p>
      {err && <p className="ad-pay-err">{err}</p>}
    </div>
  )
}

function Decision({ p, onDecide, compact = false }) {
  const [mode, setMode] = useState(null) // null | approve | reject
  const [reason, setReason] = useState('')
  const [paid, setPaid] = useState('')
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState(null)
  const run = async (action) => {
    setBusy(action)
    setErr(null)
    try {
      await onDecide(p, action, reason.trim(), undefined, action === 'approve' ? digitsOnly(paid) : undefined)
      setMode(null)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(null)
    }
  }
  if (p.status !== 'pending') return null
  if (mode === 'reject') {
    return (
      <div className={`ad-pay-reject ${compact ? 'compact' : ''}`}>
        <div className="ad-pay-reasons">
          {REASONS.map((r) => (
            <button key={r} className={reason === r ? 'on' : ''} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <input className="ad-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Sabab — xaridor şuni köradi" maxLength={300} autoFocus />
        {err && <p className="ad-pay-err">{err}</p>}
        <div className="ad-pay-actions">
          <button className="ad-btn" onClick={() => setMode(null)} disabled={Boolean(busy)}>
            Bekor qiliş
          </button>
          <button className="ad-btn ad-btn-danger" onClick={() => run('reject')} disabled={reason.trim().length < 2 || Boolean(busy)}>
            <XCircle size={15} /> {busy ? 'Yuborilmoqda…' : 'Rad etiş'}
          </button>
        </div>
      </div>
    )
  }
  if (mode === 'approve') {
    // the admin types what really arrived on the card — no approving a receipt without looking
    const sum = digitsOnly(paid)
    const plan = planFor(p, sum)
    const want = p.payAmount ?? p.amount
    const aiRead = p.check?.state === 'done' ? p.check.paid : null
    return (
      <div className={`ad-pay-reject ad-pay-approvebox ${compact ? 'compact' : ''}`}>
        <label className="ad-pay-approve-label" htmlFor={`paid-${p.id}`}>
          Kartaga <b>haqiqatda tuşgan</b> summa — ilova yoki SMS'dan qarab yozing
        </label>
        <div className="ad-pay-paid">
          <input
            id={`paid-${p.id}`}
            className="ad-input mono"
            inputMode="numeric"
            value={paid}
            onChange={(e) => setPaid(e.target.value.replace(/[^\d\s]/g, '').slice(0, 12))}
            placeholder={`Kutilgan: ${fmt(want)}`}
            autoFocus
          />
          <span>söm</span>
        </div>
        {aiRead != null && (
          <div className="ad-pay-reasons">
            <button className={sum === aiRead ? 'on ok' : ''} onClick={() => setPaid(String(aiRead))}>
              AI çekda öqigan: {fmt(aiRead)}
            </button>
          </div>
        )}
        {sum > 0 &&
          (plan.coins < 1 ? (
            <p className="ad-pay-plan bad">Bu summaga coin tegmaydi — tölovni rad eting.</p>
          ) : plan.partial ? (
            <p className="ad-pay-plan warn">
              <AlertTriangle size={14} /> Kam tuşgan: kerak {fmt(want)} söm. Şu summaga yaraşa <b>{fmt(plan.coins)} coin</b> beriladi (buyurtma {fmt(p.coins)} coin), foydalanuvçiga sababi aytiladi.
            </p>
          ) : (
            <p className="ad-pay-plan ok">
              <CheckCircle2 size={14} /> Töliq tölangan: <b>{fmt(plan.coins)} coin</b> qöşiladi.
            </p>
          ))}
        {aiRead != null && sum > 0 && sum !== aiRead && <p className="ad-pay-plan warn">AI çekda {fmt(aiRead)} söm deb öqigan — yana bir bor tekşiring.</p>}
        {err && <p className="ad-pay-err">{err}</p>}
        <div className="ad-pay-actions">
          <button className="ad-btn" onClick={() => (setMode(null), setErr(null))} disabled={Boolean(busy)}>
            Bekor qiliş
          </button>
          <button className="ad-btn ad-btn-primary ad-pay-approve" onClick={() => run('approve')} disabled={!plan || plan.coins < 1 || Boolean(busy)}>
            <Check size={15} /> {busy ? 'Tasdiqlanmoqda…' : plan && plan.coins > 0 ? `Tasdiqlaş · ${fmt(plan.coins)} coin` : 'Tasdiqlaş'}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="ad-pay-actions">
      {err && <p className="ad-pay-err">{err}</p>}
      <button className="ad-btn" onClick={() => setMode('reject')} disabled={Boolean(busy)}>
        <X size={15} /> Rad etiş
      </button>
      <button
        className="ad-btn ad-btn-primary ad-pay-approve"
        onClick={() => {
          setPaid(aiSure(p) ? String(p.check.paid) : '')
          setMode('approve')
        }}
        disabled={Boolean(busy)}
      >
        <Check size={15} /> Tasdiqlaş…
      </button>
    </div>
  )
}

/** Remove a payment with a comment (it stays under «Öçirilgan»). An approved one's coins are taken back. */
function Remove({ p, onDecide, block = false }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  if (p.status === 'cancelled') return null
  const approved = p.status === 'approved'
  const balance = p.balance ?? p.user?.coins
  if (!open) {
    return (
      <button className={`ad-btn ad-pay-remove ${block ? 'block' : ''}`} onClick={() => setOpen(true)} title="Tölovni öçiriş (izoh bilan)">
        <Trash2 size={15} /> Öçiriş
      </button>
    )
  }
  const run = async () => {
    setBusy(true)
    setErr(null)
    try {
      await onDecide(p, 'cancel', reason.trim(), notify)
      setOpen(false)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="ad-pay-reject ad-pay-removebox">
      <b className="ad-pay-remove-title">
        <Trash2 size={15} /> Tölovni öçiriş
      </b>
      {approved ? (
        <p className="ad-pay-remove-warn">
          <b>{fmt(p.coins)} coin</b> foydalanuvçi hisobidan qaytarib olinadi
          {balance != null && <> (hozir balansda {fmt(balance)} coin{balance < p.coins ? ` — faqat ${fmt(balance)} tasi olinadi` : ''})</>}. Boşqa xaridi bölmasa, Premium ham yopiladi.
        </p>
      ) : (
        <p className="ad-pay-remove-warn soft">Coinlarga tegilmaydi — tölov «Öçirilgan» röyxatiga ötadi.</p>
      )}
      <input className="ad-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Izoh — masalan: test tölovi" maxLength={300} autoFocus />
      {approved && (
        <label className="ad-pay-remove-notify">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Foydalanuvçiga bildirişnoma yuboriş
        </label>
      )}
      {err && <p className="ad-pay-err">{err}</p>}
      <div className="ad-pay-actions">
        <button className="ad-btn" onClick={() => setOpen(false)} disabled={busy}>
          Bekor qiliş
        </button>
        <button className="ad-btn ad-btn-danger" onClick={run} disabled={reason.trim().length < 2 || busy}>
          <Trash2 size={15} /> {busy ? 'Öçirilmoqda…' : 'Öçiriş'}
        </button>
      </div>
    </div>
  )
}

function Payment({ p, onDecide, onUser, onView }) {
  const u = p.user
  return (
    <article className={`ad-pay-item st-${p.status}`}>
      <Receipt p={p} onView={onView} />
      <div className="ad-pay-main">
        <header className="ad-pay-head">
          <span className="ad-pay-sum" title={p.payAmount && p.payAmount !== p.amount ? `Narx ${fmt(p.amount)} + xaridorning noyob ${fmt(p.payAmount - p.amount)} sömi` : undefined}>
            {fmt(p.ordered ? p.ordered.amount : (p.payAmount ?? p.amount))} <small>söm</small>
          </span>
          <span className="ad-pay-coins">
            <Coins size={14} /> {fmt(p.ordered?.coins ?? p.coins)} coin{(p.ordered?.pack ?? p.pack) ? ` · ${p.ordered?.pack ?? p.pack}` : ' · istalgan miqdor'}
          </span>
          {p.decidedBy === 'auto' && (
            <span className="ad-pay-auto" title="AI çekni tekşirib, avtomatik tasdiqlagan. Kartaga pul tuşmagan bölsa — «Öçiriş» coinlarni qaytarib oladi.">
              <Bot size={13} /> AI avto
            </span>
          )}
          {p.promoCode && (
            <span className="ad-pay-promo" title={p.discount ? `Çegirmasiz: ${fmt(p.listAmount)} söm` : 'Hamkor kodi bilan kelgan'}>
              {p.promoCode}
              {p.discount ? ` · −${p.discount}%` : ''}
            </span>
          )}
          <span className={`ad-pay-status st-${p.status}`}>
            <StatusIcon s={p.status} size={13} />
            {STATUS[p.status]}
          </span>
        </header>
        <div className="ad-pay-meta">
          <span className={`ad-pay-method m-${p.method}`}>{p.method.toUpperCase()}</span>
          <span className="ad-pay-card">→ {groups(p.card?.number)}</span>
          <span title={`${dateOnly(p.createdAt)} ${timeOnly(p.createdAt)}`}>
            {ago(p.createdAt)} · {dateOnly(p.createdAt)}, {timeOnly(p.createdAt)}
          </span>
        </div>
        {p.note && <p className="ad-pay-note">“{p.note}”</p>}
        {p.ordered && p.status !== 'rejected' && (
          <p className="ad-pay-partial">
            <AlertTriangle size={14} /> Qisman: {fmt(p.paid ?? p.amount)} söm tuşgan → <b>{fmt(p.coins)} coin</b> berildi (buyurtma {fmt(p.ordered.amount)} söm / {fmt(p.ordered.coins)} coin)
          </p>
        )}
        <CheckBox p={p} onDecide={onDecide} />
        {p.status === 'rejected' && p.reason && <p className="ad-pay-reason">Sabab: {p.reason}</p>}
        {p.status === 'cancelled' && (
          <p className="ad-pay-reason cancelled">
            Öçirildi{p.reason ? `: ${p.reason}` : ''}
            {p.revertedCoins != null && <> · {fmt(p.revertedCoins)} coin qaytarib olindi</>}
          </p>
        )}
        <footer className="ad-pay-foot">
          {u ? (
            <button className="ad-msg-account" onClick={() => onUser(u.id)} title="Foydalanuvçi hisobini oçiş">
              <Avatar u={u} size={24} />
              <span>
                <b>{u.name || u.email || u.phone || u.id}</b>
                {u.phone && <> · {u.phone}</>}
                {u.telegramUsername && (
                  <>
                    {' '}
                    · <Send size={11} /> @{u.telegramUsername}
                  </>
                )}
                {p.balance != null ? <> · balans {fmt(p.balance)}</> : <> · balans {fmt(u.coins)}</>}
              </span>
            </button>
          ) : (
            <span className="ad-muted">Hisob öçirilgan</span>
          )}
          <div className="ad-pay-actions">
            {p.status !== 'pending' && <Remove p={p} onDecide={onDecide} />}
            <Decision p={p} onDecide={onDecide} />
          </div>
        </footer>
        {p.status === 'pending' && <Remove p={p} onDecide={onDecide} block />}
      </div>
    </article>
  )
}

function ReceiptViewer({ p, onClose, onDecide }) {
  const [state, setState] = useState(p)
  const want = p.payAmount ?? p.amount
  const url = apiUrl(p.receipt.url)
  const image = p.receipt.mime.startsWith('image/') && !p.receipt.mime.includes('heic')
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="ad-pay-viewer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ad-pay-viewer-box">
        <div className="ad-pay-viewer-doc">
          {image ? <img src={url} alt="Çek" /> : p.receipt.mime.includes('pdf') ? <iframe src={url} title="Çek" /> : <p>Bu fayl turini brauzer körsata olmaydi — yuklab oling.</p>}
        </div>
        <aside className="ad-pay-viewer-side">
          <button className="ad-icon ad-pay-viewer-x" onClick={onClose} aria-label="Yopiş">
            <X size={18} />
          </button>
          <span className="ad-pay-viewer-label">Ötkazilişi kerak</span>
          <b className="ad-pay-viewer-sum">
            {fmt(p.ordered ? p.ordered.amount : want)} <small>söm</small>
          </b>
          <span className="ad-pay-coins">
            <Coins size={14} /> {fmt(p.coins)} coin
          </span>
          {p.discount > 0 && (
            <span className="ad-pay-promo">
              {p.promoCode} · −{p.discount}% · çegirmasiz {fmt(p.listAmount)} söm
            </span>
          )}
          <dl>
            <dt>Karta</dt>
            <dd>
              {p.method.toUpperCase()} · {groups(p.card?.number)}
            </dd>
            <dt>Xaridor</dt>
            <dd>{p.user?.name || p.user?.email || p.user?.phone || '—'}</dd>
            <dt>Yuborilgan</dt>
            <dd>
              {dateOnly(p.createdAt)}, {timeOnly(p.createdAt)}
            </dd>
            {p.note && (
              <>
                <dt>Izoh</dt>
                <dd>{p.note}</dd>
              </>
            )}
          </dl>
          <CheckBox
            p={state}
            onDecide={async (x, action) => {
              const r = await onDecide(x, action)
              setState((s) => ({ ...s, check: r.check }))
              return r
            }}
          />
          <a className="ad-btn" href={url} target="_blank" rel="noreferrer">
            <ExternalLink size={15} /> Yangi oynada oçiş
          </a>
          {state.status === 'pending' ? (
            <Decision
              p={state}
              compact
              onDecide={async (x, action, reason, notify, paid) => {
                const r = await onDecide(x, action, reason, notify, paid)
                setState((s) => ({ ...s, status: r.status, ...(action === 'approve' ? { coins: r.coins, ordered: r.ordered, paid: r.paid, decidedBy: r.decidedBy } : {}) }))
                return r
              }}
            />
          ) : (
            <span className={`ad-pay-status big st-${state.status}`}>
              <StatusIcon s={state.status} size={16} />
              {STATUS[state.status]}
            </span>
          )}
          <Remove
            p={state}
            block
            onDecide={async (x, action, reason, notify) => {
              const r = await onDecide(x, action, reason, notify)
              setState((s) => ({ ...s, status: r.status, reason: r.reason, revertedCoins: r.revertedCoins }))
              return r
            }}
          />
        </aside>
      </div>
    </div>
  )
}

/* ───────── the AI check and auto-approval ───────── */

/** An on / off switch (role="switch"), big or small. */
function Switch({ on, onChange, disabled, label, big = false }) {
  return (
    <button type="button" role="switch" aria-checked={Boolean(on)} aria-label={label} className={`ad-switch ${on ? 'on' : ''} ${big ? 'big' : ''}`} onClick={() => onChange(!on)} disabled={disabled}>
      <span className="ad-switch-knob" />
    </button>
  )
}

function CheckPanel() {
  const { data, error, reload } = useLoad(() => admin.paymentCheck(), [])
  const [form, setForm] = useState(null) // the limits being typed
  const [live, setLive] = useState(null) // the switches as saved on the server
  const [busy, setBusy] = useState(null) // the key being saved
  const [err, setErr] = useState(null)
  const [saved, setSaved] = useState(null)
  const [asking, setAsking] = useState(false) // «turn auto-approval on?» shown
  useEffect(() => {
    if (!data) return
    setLive(data.settings)
    // typed limits are kept while the switches change
    setForm((f) => f ?? { ...data.settings })
  }, [data])
  const ai = Boolean(data?.ai)
  const st = live ?? data?.settings
  const autoOn = Boolean(ai && st?.ai && st?.auto)
  const dirty = form && st && ['autoMax', 'perUserDay', 'dayMax'].some((k) => Number(form[k]) !== st[k])

  const save = async (patch, what) => {
    setBusy(what)
    setErr(null)
    const before = live
    setLive((x) => ({ ...x, ...patch })) // the switch moves at once; put back if the server refuses
    try {
      const res = await admin.savePaymentCheck(patch)
      setLive(res.settings)
      if (what === 'limits') setForm({ ...res.settings })
      setSaved(what)
      setTimeout(() => setSaved((x) => (x === what ? null : x)), 2200)
      reload()
      return true
    } catch (e) {
      setLive(before)
      setErr(e.message)
      return false
    } finally {
      setBusy(null)
    }
  }
  const setAuto = (on) => {
    if (on) return setAsking(true)
    setAsking(false)
    save({ auto: false }, 'auto')
  }

  const row = ({ k, label, hint, disabled }) => (
    <div key={k} className={`ad-paycheck-toggle ${disabled ? 'off' : ''}`}>
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <Switch on={st?.[k]} label={label} disabled={Boolean(busy) || !st || disabled} onChange={(v) => save({ [k]: v }, k)} />
    </div>
  )
  // plain render helper, not a component: a component made inside a render would remount its input on every key
  const num = ({ k, label, unit }) => (
    <label key={k} className="ad-paycheck-num">
      <span>{label}</span>
      <span className="ad-pay-paid">
        <input className="ad-input mono" inputMode="numeric" value={form ? fmt(form[k]) : ''} onChange={(e) => setForm((f) => ({ ...f, [k]: digitsOnly(e.target.value) }))} disabled={Boolean(busy) || !form} />
        <span>{unit}</span>
      </span>
    </label>
  )

  return (
    <section className={`ad-card ad-paycheck ${autoOn ? 'is-on' : 'is-off'}`}>
      <div className="ad-paycheck-master">
        <span className="ad-paycheck-master-ic">
          <Bot size={22} />
        </span>
        <div className="ad-paycheck-master-text">
          <h2>
            Avto-tasdiq{' '}
            <span className={`ad-paycheck-state ${autoOn ? 'on' : ''}`}>{!data ? '…' : autoOn ? 'YONIQ' : 'ÖÇIQ'}</span>
            {saved === 'auto' && (
              <span className="ad-paycheck-saved">
                <Check size={14} /> Saqlandi
              </span>
            )}
          </h2>
          <p>
            {!data
              ? 'Yuklanmoqda…'
              : !ai
                ? 'AI ulanmagan (ANTHROPIC_API_KEY yöq) — çeklarni faqat siz tekşirasiz.'
                : autoOn
                  ? `AI töliq mos çekni özi tasdiqlaydi (${fmt(st.autoMax)} sömgaça, kuniga ${fmt(st.perUserDay)} ta / jami ${fmt(st.dayMax)} söm). Bugun: ${fmt(data.today.n)} ta · ${fmt(data.today.som)} söm${data.undone30 ? ` · 30 kunda ${fmt(data.undone30)} tasi bekor qilingan` : ''}.`
                  : st?.ai
                    ? 'Har bir çekni siz tasdiqlaysiz. AI baribir öqib, mos kelmagan joylarni qizil bilan belgilaydi.'
                    : 'AI ham öçiq: çeklarni faqat siz tekşirasiz, hech narsa belgilanmaydi.'}
          </p>
        </div>
        <Switch big on={autoOn} label="Avto-tasdiq" disabled={!data || !ai || Boolean(busy)} onChange={setAuto} />
      </div>

      {asking && !autoOn && (
        <div className="ad-paycheck-ask" role="alertdialog" aria-label="Avto-tasdiqni yoqiş">
          <p>
            <b>Avto-tasdiq yoqilsinmi?</b> AI faqat hammasi yaşil bölgan çekni tasdiqlaydi: noyob summa aniq mos, bizning karta, yangi sana, holat muvaffaqiyatli, çek takror emas. Bitta tölov{' '}
            <b>{fmt(st?.autoMax ?? 0)} söm</b>gaça, bir odamga kuniga <b>{fmt(st?.perUserDay ?? 0)} ta</b>, kuniga jami <b>{fmt(st?.dayMax ?? 0)} söm</b>gaça. Har biri botga «↩️ Bekor qiliş» tugmasi bilan keladi.
          </p>
          <div className="ad-pay-actions">
            <button className="ad-btn" onClick={() => setAsking(false)} disabled={Boolean(busy)}>
              Yöq
            </button>
            <button
              className="ad-btn ad-btn-primary"
              disabled={Boolean(busy)}
              onClick={async () => {
                if (await save({ ai: true, auto: true }, 'auto')) setAsking(false)
              }}
            >
              <Check size={15} /> {busy === 'auto' ? 'Yoqilmoqda…' : 'Ha, yoqilsin'}
            </button>
          </div>
        </div>
      )}

      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <div className="ad-paycheck-body">
          <div className="ad-paycheck-toggles">
            {row({ k: 'ai', label: 'Çekni AI öqisin', hint: 'Summa, karta, ism, sana, holat, takroriy çek va tahrir belgilari tekşiriladi (bir çek ≈ 5 söm). Öçirilsa, avto-tasdiq ham işlamaydi.', disabled: !ai })}
            {row({ k: 'partial', label: 'Kam tölovni ham avto-tasdiqlaş', hint: 'Tuşgan summaga yaraşa coin beriladi (35 000 söm → 301 coin), qolgani yaşil bölsa. Öçiq bölsa, kam tölovni siz hal qilasiz.', disabled: !autoOn })}
          </div>
          <div className="ad-paycheck-limits">
            {num({ k: 'autoMax', label: 'Avto-tasdiq çegarasi (bitta tölov)', unit: 'söm' })}
            {num({ k: 'perUserDay', label: 'Bir foydalanuvçiga kuniga', unit: 'ta' })}
            {num({ k: 'dayMax', label: 'Kunlik jami avto-tasdiq', unit: 'söm' })}
            <button className="ad-btn ad-btn-primary" disabled={!dirty || Boolean(busy)} onClick={() => save({ autoMax: Number(form.autoMax), perUserDay: Number(form.perUserDay), dayMax: Number(form.dayMax) }, 'limits')}>
              {busy === 'limits' ? 'Saqlanmoqda…' : saved === 'limits' ? 'Saqlandi ✓' : 'Saqlaş'}
            </button>
          </div>
          <p className="ad-paycheck-note">
            <AlertTriangle size={14} /> AI faqat rasmni öqiydi — pul haqiqatda tuşganini bilmaydi. Avto-tasdiqlangan tölov kartangizda körinmasa, botdagi «↩️ Bekor qiliş» yoki şu yerdagi «Öçiriş» coinlarni qaytarib oladi. Rad etilgan tölovi bor foydalanuvçilar avto-tasdiqlanmaydi. Özgarişlar darhol kuçga kiradi — AI öqiyotgan çekka ham.
          </p>
          {err && <p className="ad-pay-err">{err}</p>}
        </div>
      )}
    </section>
  )
}

/* ───────── cards buyers pay to ───────── */

function CardsPanel() {
  const { data, error, reload } = useLoad(() => admin.paymentCards(), [])
  const [edit, setEdit] = useState(null) // method being edited
  const [form, setForm] = useState({ number: '', holder: '', enabled: true })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const cards = data?.cards
  const live = cards ? METHODS.filter((m) => cards[m].enabled && cards[m].number).length : 0

  const open = (m) => {
    setEdit(m)
    setErr(null)
    setForm({ number: groups(cards[m].number), holder: cards[m].holder, enabled: cards[m].enabled })
  }
  const save = async (m, patch) => {
    setBusy(true)
    setErr(null)
    try {
      await admin.savePaymentCards({ [m]: patch })
      setEdit(null)
      reload()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ad-card ad-paycards">
      <div className="ad-card-head">
        <div>
          <h2>
            <CreditCard size={18} /> Tölov kartalari
          </h2>
          <p>{cards ? (live ? `${live} ta karta xaridorlarga körsatilmoqda` : 'Hali karta yöq — xaridorlar tölov qila olmaydi') : 'Yuklanmoqda…'}</p>
        </div>
      </div>
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <div className="ad-paycards-grid">
          {METHODS.map((m) => {
            const c = cards?.[m]
            const on = c?.enabled && c?.number
            return edit === m ? (
              <form
                key={m}
                className={`ad-paycard editing m-${m}`}
                onSubmit={(e) => {
                  e.preventDefault()
                  save(m, { number: form.number, holder: form.holder, enabled: form.enabled })
                }}
              >
                <span className="ad-paycard-brand">{m.toUpperCase()}</span>
                <input
                  className="ad-input mono"
                  inputMode="numeric"
                  value={form.number}
                  onChange={(e) => setForm((f) => ({ ...f, number: groups(e.target.value.replace(/\D/g, '').slice(0, 16)) }))}
                  placeholder="0000 0000 0000 0000"
                  autoFocus
                />
                <input className="ad-input" value={form.holder} onChange={(e) => setForm((f) => ({ ...f, holder: e.target.value }))} placeholder="Karta egasi (masalan: ALIYEV ALI)" maxLength={80} />
                <label className="ad-paycard-toggle">
                  <input type="checkbox" checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))} /> Xaridorlarga körsatiş
                </label>
                {err && <p className="ad-pay-err">{err}</p>}
                <div className="ad-pay-actions">
                  <button type="button" className="ad-btn" onClick={() => setEdit(null)} disabled={busy}>
                    Bekor qiliş
                  </button>
                  <button className="ad-btn ad-btn-primary" disabled={busy || (form.number.replace(/\D/g, '').length !== 16 && form.number.replace(/\D/g, '').length !== 0)}>
                    {busy ? 'Saqlanmoqda…' : 'Saqlaş'}
                  </button>
                </div>
              </form>
            ) : (
              <div key={m} className={`ad-paycard m-${m} ${on ? 'on' : 'off'}`}>
                <div className="ad-paycard-top">
                  <span className="ad-paycard-brand">{m.toUpperCase()}</span>
                  <span className={`ad-paycard-state ${on ? 'on' : ''}`}>{on ? 'Faol' : c?.number ? 'Öçirilgan' : 'Kiritilmagan'}</span>
                </div>
                <b className="ad-paycard-number">{c?.number ? groups(c.number) : '•••• •••• •••• ••••'}</b>
                <span className="ad-paycard-holder">{c?.holder || 'Karta egasi kiritilmagan'}</span>
                <div className="ad-paycard-btns">
                  {c?.number && (
                    <button className="ad-paycard-btn" onClick={() => save(m, { enabled: !c.enabled })} disabled={busy || !cards}>
                      {c.enabled ? 'Öçiriş' : 'Yoqiş'}
                    </button>
                  )}
                  <button className="ad-paycard-btn" onClick={() => open(m)} disabled={!cards}>
                    <Pencil size={13} /> {c?.number ? 'Tahrirlaş' : 'Karta qöşiş'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
