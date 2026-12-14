// Donatlar: gifts sent with «Qöllab-quvvatlaş». Each comes with a receipt; the team checks that the money
// arrived, then approves (the donor is thanked and, if they allowed it, shown on the wall) or rejects.
// Here too: switch donations on/off and set this month's goal shown in the dialog.
import { useEffect, useState } from 'react'
import { CalendarDays, CalendarRange, Check, Eye, EyeOff, Heart, MailCheck, Send, Sun, Users, X } from 'lucide-react'
import { admin, apiUrl } from './api.js'
import { NEW_DONATION } from './alerts.jsx'
import { Card, Delta, ErrorBox, Kpi, PageHead, RefreshButton, Segmented, useLoad } from './parts.jsx'
import { ago, dateTime, fmt } from './format.js'
import './donations.css'

const STATUSES = [
  { value: 'pending', label: 'Kutilmoqda' },
  { value: 'approved', label: 'Tasdiqlangan' },
  { value: 'rejected', label: 'Rad etilgan' },
  { value: 'all', label: 'Hammasi' },
]
// Ready thank-you notes: a click puts the text in the box (the donor's name and sum filled in), then it can be edited
const THANKS = [
  {
    label: 'Samimiy rahmat',
    text: (n, s) =>
      `Hurmatli ${n}! ${s} söm yordamingiz uçun çin dildan rahmat. Sizning qöllab-quvvatlaşingiz QalamAI'ni har kuni yanada yaxşiroq qilişimizga kuç beradi. Biz buni heç qaçon unutmaymiz! 💚\n\nHurmat bilan, QalamAI jamoasi`,
  },
  {
    label: 'Jamoa nomidan',
    text: (n, s) =>
      `Assalomu alaykum, ${n}! Bizga işonganingiz va ${s} söm hadyangiz uçun butun jamoamiz nomidan katta rahmat. Sizning hissangiz bilan yangi imkoniyatlar ustida işlayapmiz — tez orada ularni birinçilardan bölib körasiz. 🚀\n\nQalamAI jamoasi`,
  },
  {
    label: 'Ilhomli tilak',
    text: (n, s) =>
      `Aziz ${n}, siz kabi homiylar borligi — bizning eng katta ilhomimiz. ${s} söm hadyangiz minglab öquvçi va talabalarning ilm yölidagi qadamlariga xizmat qiladi. Sizga omad, baraka va doimo yaxşi kayfiyat tilaymiz! 🙏\n\nMinnatdorçilik bilan, QalamAI jamoasi`,
  },
]

function Thanks({ d, onDone }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const name = d.name || d.user?.name || 'döstimiz'
  const send = async () => {
    setBusy(true)
    setErr(null)
    try {
      await admin.replyDonation(d.id, text.trim())
      setOpen(false)
      onDone()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  if (!d.user)
    return <p className="ad-don-muted">Hisobsiz donat — taşakkurnoma yetib bormaydi</p>
  return (
    <div className="ad-don-thanks">
      {d.reply && !open && (
        <div className="ad-don-sent">
          <b>
            <MailCheck size={14} /> Taşakkurnoma yuborilgan <span className="ad-don-muted">· {ago(d.repliedAt)}</span>
          </b>
          <p>{d.reply}</p>
        </div>
      )}
      {open ? (
        <div className="ad-don-compose">
          <div className="ad-don-demos">
            {THANKS.map((x) => (
              <button key={x.label} type="button" className="ad-don-demo" onClick={() => setText(x.text(name, fmt(d.amount)))}>
                {x.label}
              </button>
            ))}
          </div>
          <textarea
            className="ad-input ad-don-text"
            rows={5}
            maxLength={1500}
            autoFocus
            value={text}
            placeholder="Taşakkurnoma matni — yuqoridagi namunalardan birini bosing yoki özingiz yozing"
            onChange={(e) => setText(e.target.value)}
          />
          {err && <p className="ad-don-reason">{err}</p>}
          <div className="ad-don-acts">
            <button className="ad-btn ad-btn-primary" disabled={busy || text.trim().length < 2} onClick={send}>
              <Send size={14} /> Yuboriş
            </button>
            <button className="ad-btn" disabled={busy} onClick={() => setOpen(false)}>
              Bekor
            </button>
            <span className="ad-don-muted">Foydalanuvçiga bildiriş (sayt, push va Telegram) bölib boradi</span>
          </div>
        </div>
      ) : (
        <div className="ad-don-acts">
          <button
            className="ad-btn ad-btn-sm"
            onClick={() => {
              setText(d.reply || '')
              setOpen(true)
            }}
          >
            <Heart size={14} /> {d.reply ? 'Yana taşakkurnoma yoziş' : 'Taşakkurnoma yoziş'}
          </button>
        </div>
      )}
    </div>
  )
}

const receiptUrl = (id) => apiUrl(`/api/v1/admin/donations/${encodeURIComponent(id)}/receipt`)
const digits = (s) => Number(String(s).replace(/\D/g, '')) || 0

/** Approved söm by approval time (Tashkent): each card is compared with the same stretch before it. */
const PERIODS = [
  { key: 'day', prev: 'prevDay', label: 'Bugun', icon: Sun, was: 'kecha şu vaqtgaça' },
  { key: 'week', prev: 'prevWeek', label: 'Şu hafta', icon: CalendarRange, was: 'ötgan hafta' },
  { key: 'month', prev: 'prevMonth', label: 'Şu oy', icon: CalendarDays, was: 'ötgan oy' },
]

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
        {d.status === 'approved' && <Thanks d={d} onDone={onDone} />}
      </div>
    </article>
  )
}

export default function DonationsPage() {
  const [status, setStatus] = useState('pending')
  const { data, error, busy, reload } = useLoad(() => admin.donations({ status }), [status])
  // a new receipt / donation announced by the panel shows up here without a tap
  useEffect(() => {
    window.addEventListener(NEW_DONATION, reload)
    return () => window.removeEventListener(NEW_DONATION, reload)
  })
  return (
    <div className="ad-page ad-donations">
      <PageHead title="Donatlar" sub="«Qöllab-quvvatlaş» orqali kelgan yordamlar — çekni körib, pul tuşganini tekşirib tasdiqlang">
        <RefreshButton onClick={reload} busy={busy} />
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && (
        <>
          {data.periods && (
            <div className="ad-kpis ad-don-periods">
              {PERIODS.map(({ key, prev, label, icon, was }) => (
                <Kpi
                  key={key}
                  label={label}
                  value={`${fmt(data.periods[key].som)} söm`}
                  icon={icon}
                  accent={key === 'day'}
                  delta={<Delta now={data.periods[key].som} prev={data.periods[prev].som} />}
                  spark={key === 'day' && data.periods.days?.some(Boolean) ? data.periods.days : undefined}
                  foot={`${fmt(data.periods[key].n)} ta donat · ${was}: ${fmt(data.periods[prev].som)} söm`}
                />
              ))}
            </div>
          )}
          <div className="ad-kpis ad-don-totals">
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
