// Donatlar: gifts sent with «Qöllab-quvvatlaş». Each comes with a receipt; the team checks that the money
// arrived, then approves (the donor is thanked and, if they allowed it, shown on the wall) or rejects.
// Here too: switch donations on/off and set this month's goal shown in the dialog.
import { useState } from 'react'
import { Check, Eye, EyeOff, Heart, Target, Users, X } from 'lucide-react'
import { admin, apiUrl } from './api.js'
import { Card, ErrorBox, Kpi, PageHead, RefreshButton, Segmented, useLoad } from './parts.jsx'
import { ago, dateTime, fmt } from './format.js'
import './donations.css'

const STATUSES = [
  { value: 'pending', label: 'Kutilmoqda' },
  { value: 'approved', label: 'Tasdiqlangan' },
  { value: 'rejected', label: 'Rad etilgan' },
  { value: 'all', label: 'Hammasi' },
]
const receiptUrl = (id) => apiUrl(`/api/v1/admin/donations/${encodeURIComponent(id)}/receipt`)
const digits = (s) => Number(String(s).replace(/\D/g, '')) || 0

function Settings({ settings, month, onSaved }) {
  const [goal, setGoal] = useState(fmt(settings.goal))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const save = async (patch) => {
    setBusy(true)
    setMsg(null)
    try {
      await admin.saveDonationSettings(patch)
      setMsg('Saqlandi')
      onSaved()
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy(false)
    }
  }
  const pct = Math.min(100, (month.som / Math.max(1, settings.goal)) * 100)
  return (
    <Card title="Sozlamalar" sub="Donat oynasida körinadigan oylik maqsad">
      <div className="ad-don-set">
        <label className="ad-don-toggle">
          <input type="checkbox" checked={settings.enabled} disabled={busy} onChange={(e) => save({ enabled: e.target.checked })} />
          <span>{settings.enabled ? 'Donat yoqilgan' : 'Donat öçirilgan'}</span>
        </label>
        <label className="ad-field">
          <span>Oylik maqsad (söm)</span>
          <div className="ad-don-goal-row">
            <input className="ad-input" inputMode="numeric" value={goal} onChange={(e) => setGoal(fmt(digits(e.target.value)))} />
            <button className="ad-btn ad-btn-primary" disabled={busy || digits(goal) < 10000} onClick={() => save({ goal: digits(goal) })}>
              Saqlaş
            </button>
          </div>
        </label>
        <div className="ad-don-bar">
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="ad-don-muted">
          Shu oy: <b>{fmt(month.som)}</b> / {fmt(settings.goal)} söm · {fmt(month.n)} ta donat
          {msg && <em> · {msg}</em>}
        </p>
      </div>
    </Card>
  )
}

function Row({ d, onDone }) {
  const [amount, setAmount] = useState(fmt(d.amount))
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const image = d.receiptMime.startsWith('image/') && !d.receiptMime.includes('heic')
  const act = async (fn) => {
    setBusy(true)
    setErr(null)
    try {
      await fn()
      onDone()
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }
  const who = d.user ? d.user.name || d.user.email || d.user.phone || (d.user.telegramUsername && `@${d.user.telegramUsername}`) : '—'
  return (
    <article className={`ad-card ad-don-item s-${d.status}`}>
      <a className="ad-don-receipt" href={receiptUrl(d.id)} target="_blank" rel="noreferrer" title="Çekni oçiş">
        {image ? <img src={receiptUrl(d.id)} alt="Çek" loading="lazy" /> : <span>{d.receiptMime.includes('pdf') ? 'PDF' : 'HEIC'}</span>}
      </a>
      <div className="ad-don-body">
        <div className="ad-don-top">
          <b className="ad-don-sum">{fmt(d.amount)} söm</b>
          <span className={`ad-don-method m-${d.method}`}>{d.method.toUpperCase()}</span>
          <span className="ad-don-muted" title={dateTime(d.createdAt)}>
            {ago(d.createdAt)}
          </span>
        </div>
        <p className="ad-don-name">
          <Heart size={13} /> {d.name || 'Ismsiz'} {!d.public && <span className="ad-don-tag">devorda körinmaydi</span>}
          <span className="ad-don-muted">
            {' '}
            · hisob:{' '}
            {d.user ? (
              <a href={`#users/${d.user.id}`}>{who}</a>
            ) : (
              who
            )}
          </span>
        </p>
        {d.message && <q className="ad-don-msg">{d.message}</q>}
        {d.status === 'rejected' && d.reason && <p className="ad-don-reason">Sabab: {d.reason}</p>}
        {err && <p className="ad-don-reason">{err}</p>}

        {d.status === 'pending' ? (
          rejecting ? (
            <div className="ad-don-acts">
              <input className="ad-input" autoFocus value={reason} placeholder="Sabab (masalan: pul tuşmadi)" onChange={(e) => setReason(e.target.value)} />
              <button className="ad-btn ad-btn-danger" disabled={busy || reason.trim().length < 2} onClick={() => act(() => admin.rejectDonation(d.id, reason.trim()))}>
                Rad etiş
              </button>
              <button className="ad-btn" onClick={() => setRejecting(false)}>
                Bekor
              </button>
            </div>
          ) : (
            <div className="ad-don-acts">
              <label className="ad-don-paid">
                <span>Tuşgan summa</span>
                <input className="ad-input" inputMode="numeric" value={amount} onChange={(e) => setAmount(fmt(digits(e.target.value)))} />
              </label>
              <button className="ad-btn ad-btn-primary" disabled={busy || !digits(amount)} onClick={() => act(() => admin.approveDonation(d.id, digits(amount)))}>
                <Check size={15} /> Tasdiqlaş
              </button>
              <button className="ad-btn" disabled={busy} onClick={() => setRejecting(true)}>
                <X size={15} /> Rad etiş
              </button>
            </div>
          )
        ) : d.status === 'approved' ? (
          <div className="ad-don-acts">
            <button className="ad-btn ad-btn-sm" disabled={busy} onClick={() => act(() => admin.setDonationPublic(d.id, !d.public))}>
              {d.public ? <EyeOff size={14} /> : <Eye size={14} />} {d.public ? 'Devordan yaşiriş' : 'Devorda körsatiş'}
            </button>
          </div>
        ) : null}
      </div>
    </article>
  )
}

export default function DonationsPage() {
  const [status, setStatus] = useState('pending')
  const { data, error, busy, reload } = useLoad(() => admin.donations({ status }), [status])
  return (
    <div className="ad-page ad-donations">
      <PageHead title="Donatlar" sub="«Qöllab-quvvatlaş» orqali kelgan yordamlar — çekni körib, pul tuşganini tekşirib tasdiqlang">
        <RefreshButton onClick={reload} busy={busy} />
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && (
        <>
          <div className="ad-kpis">
            <Kpi label="Shu oy" value={`${fmt(data.month.som)} söm`} icon={Target} foot={`${fmt(data.month.n)} ta donat`} accent />
            <Kpi label="Jami tasdiqlangan" value={`${fmt(data.amounts.approved)} söm`} icon={Heart} foot={`${fmt(data.counts.approved)} ta`} />
            <Kpi label="Kutilmoqda" value={fmt(data.counts.pending)} icon={Users} foot={`${fmt(data.amounts.pending)} söm`} />
          </div>
          <Settings settings={data.settings} month={data.month} onSaved={reload} />
          <Segmented
            value={status}
            onChange={setStatus}
            options={STATUSES.map((s) => ({ value: s.value, label: s.value !== 'all' && data.counts[s.value] ? `${s.label} · ${data.counts[s.value]}` : s.label }))}
          />
          <div className="ad-don-list">
            {data.items.length ? data.items.map((d) => <Row key={d.id} d={d} onDone={reload} />) : <p className="ad-empty">Bu yerda hozirça donat yöq</p>}
          </div>
        </>
      )}
    </div>
  )
}
