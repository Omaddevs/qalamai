// «AI balans»: the Anthropic (Claude API) credit left, live. Anthropic has no API for the balance, so
// the admin types what the Console shows once (after each top-up); every Claude call the server makes
// afterwards is priced as it ends and subtracted. New calls arrive over an event stream.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, CalendarDays, CheckCircle2, Cpu, DollarSign, Pencil, Radio, Save, Wallet, X } from 'lucide-react'
import { admin } from './api.js'
import { AreaChart } from './charts.jsx'
import { ago, dateTime, dayLabel, fmt, timeOnly } from './format.js'
import { Card, ErrorBox, Kpi, PageHead, RefreshButton, useLoad } from './parts.jsx'
import './promocodes.css'

const SOURCE = {
  deck: 'Taqdimot',
  brief: 'Brif tahlili',
  doc: 'Hujjat (referat, kurs işi …)',
  cards: 'Hisobot / portfolio / taklifnoma',
  narrate: 'AI taqdimotçi',
  handwriting: 'Qöl yozuvi → Word',
  'ai-detect': 'AI detektor',
  humanize: 'Humanizer',
  originality: 'Originallik',
  receipt: 'Tölov çeki tekşiruvi',
  ai: 'Boşqa AI',
}
const LOW = 1 // $ — below this the balance card turns red

const money = (x, digits) => {
  const v = Number(x ?? 0)
  const d = digits ?? (Math.abs(v) < 0.01 && v !== 0 ? 4 : 2)
  return `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(d)}`
}
const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2).replace('.', ',')}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace('.', ',')}K` : fmt(n))
const startOfDayUtc = () => {
  const d = new Date()
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

export default function AiBalancePage() {
  const { data, error, busy, reload } = useLoad(() => admin.aiBalance(), [])
  const [view, setView] = useState(null) // data plus the calls that arrived live
  const [live, setLive] = useState(false)
  const [flash, setFlash] = useState(0)
  const [edit, setEdit] = useState(false)

  useEffect(() => {
    if (data) setView(data)
  }, [data])

  // the panel re-reads the whole summary every minute, and adds each call the moment it ends
  useEffect(() => {
    const t = setInterval(reload, 60_000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let es
    let retry
    const open = () => {
      es = new EventSource(admin.aiBalanceStreamUrl(), { withCredentials: true })
      es.onopen = () => setLive(true)
      es.onerror = () => {
        setLive(false)
        es.close()
        retry = setTimeout(open, 5000)
      }
      es.onmessage = (e) => {
        let ev
        try {
          ev = JSON.parse(e.data)
        } catch {
          return
        }
        if (ev.type !== 'call') return
        const c = ev.call
        setView((v) => (v ? addCall(v, c) : v))
        setFlash((n) => n + 1)
      }
    }
    open()
    return () => {
      clearTimeout(retry)
      es?.close()
    }
  }, [])

  const v = view
  const chart = useMemo(() => {
    if (!v) return []
    const byDay = new Map(v.days.map((d) => [d.day, d.usd]))
    const out = []
    const today = startOfDayUtc()
    for (let i = 29; i >= 0; i--) {
      const day = new Date(today - i * 86_400_000).toISOString().slice(0, 10)
      out.push({ label: dayLabel(day), sub: dayLabel(day), value: Math.round((byDay.get(day) ?? 0) * 100) })
    }
    return out
  }, [v])

  const low = v?.remaining != null && v.remaining < LOW

  return (
    <div className="ad-page ad-promos">
      <PageHead title="AI balans" sub="Anthropic (Claude API) hisobidagi pul: qancha qoldi va qayerga ketyapti — jonli">
        <span className={`ad-ai-live ${live ? 'on' : ''}`} title={live ? 'Har bir AI çaqiruvi şu zahoti qöşiladi' : 'Jonli ulaniş yöq — har daqiqada yangilanadi'}>
          <Radio size={14} /> {live ? 'Jonli' : 'Ulanmoqda…'}
        </span>
        <RefreshButton onClick={reload} busy={busy} />
      </PageHead>
      {error && !v && <ErrorBox error={error} onRetry={reload} />}

      {v && (
        <>
          {!v.aiOn && (
            <Card>
              <p className="ad-ai-note bad">
                <AlertTriangle size={16} /> Serverda ANTHROPIC_API_KEY yöq — AI öçiq, sarf ham yöq.
              </p>
            </Card>
          )}

          {v.aiOn && v.aiProblem && (
            <Card>
              <p className="ad-ai-note bad">
                <AlertTriangle size={16} />{' '}
                {v.aiProblem === 'credit'
                  ? 'AI hozir işlamayapti: Anthropic balansi tugadi yoki sarf limitiga yetildi. Konsolda «Add funds» yoki Limits’ni oşiring.'
                  : 'AI hozir işlamayapti: Anthropic kalitni rad etdi. Serverga yangi ANTHROPIC_API_KEY qöying.'}
              </p>
            </Card>
          )}

          <section className={`ad-card ad-ai-hero ${low ? 'low' : ''}`}>
            <div className="ad-ai-hero-main">
              <span className="ad-ai-hero-label">
                <Wallet size={16} /> Qolgan balans
              </span>
              {v.anchor && !edit ? (
                <>
                  <b className={`ad-ai-hero-value ${flash ? 'tick' : ''}`} key={flash}>{money(v.remaining, 2)}</b>
                  <p className="ad-ai-hero-foot">
                    {dateTime(v.anchor.at)} da Konsolda <b>{money(v.anchor.usd, 2)}</b> edi · şundan beri <b>{money(v.spentSinceAnchor?.usd ?? 0)}</b> sarflandi ({fmt(v.spentSinceAnchor?.calls ?? 0)} ta çaqiruv)
                  </p>
                  {low && (
                    <p className="ad-ai-note bad">
                      <AlertTriangle size={15} /> Balans kam qoldi — tugasa AI taqdimot, hujjat va originallik işlamay qoladi. Konsolda «Add funds».
                    </p>
                  )}
                </>
              ) : (
                <AnchorForm initial={v.anchor?.usd} onCancel={v.anchor ? () => setEdit(false) : null} onSaved={(d) => (setView(d), setEdit(false))} />
              )}
            </div>
            {v.anchor && !edit && (
              <button className="ad-btn" onClick={() => setEdit(true)}>
                <Pencil size={14} /> Balansni kiritiş
              </button>
            )}
          </section>

          <div className="ad-kpis">
            <Kpi label="Bugun sarflandi" icon={DollarSign} value={money(v.today.usd)} foot={`${fmt(v.today.calls)} ta çaqiruv · ${tokens(v.today.tokens)} token`} />
            <Kpi label="Şu oy" icon={CalendarDays} value={money(v.month.usd)} foot={`${fmt(v.month.calls)} ta çaqiruv · ${tokens(v.month.tokens)} token`} />
            <Kpi label="Bitta çaqiruv örtaça" icon={Activity} value={money(v.month.calls ? v.month.usd / v.month.calls : 0)} foot="Şu oy böyiça" />
            <Kpi
              label="Anthropic hisoboti (şu oy)"
              icon={CheckCircle2}
              value={v.official?.connected && v.official.monthUsd != null ? money(v.official.monthUsd) : '—'}
              foot={
                !v.official?.connected
                  ? 'Admin API kaliti ulanmagan'
                  : v.official.error
                    ? v.official.error
                    : `Anthropic maʼlumoti ${v.official.refreshedAt ? ago(v.official.refreshedAt) : ''} gaça (4–24 soat keçikadi)`
              }
            />
          </div>

          <div className="ad-grid-2 ad-grid-wide">
            <Card title="Kunlik sarf" sub="Oxirgi 30 kun, sentda (100 sent = $1)">
              <AreaChart data={chart} name="sent" id="aibal" height={240} />
            </Card>
            <div className="ad-col">
              <Card title="Nimaga ketyapti" sub="Şu oy, vosita böyiça">
                <SpendList items={v.bySource.map((s) => ({ key: s.source, label: SOURCE[s.source] ?? s.source, usd: s.usd, calls: s.calls }))} />
              </Card>
              <Card title="Modellar" sub="Şu oy">
                <SpendList items={v.byModel.map((s) => ({ key: s.model, label: s.model, usd: s.usd, calls: s.calls, mono: true }))} />
              </Card>
            </div>
          </div>

          <Card title="Oxirgi çaqiruvlar" sub="Har biri tugaşi bilan şu yerda paydo böladi" right={<span className="ad-ai-muted">{v.recent.length ? `oxirgisi ${ago(v.recent[0].at)}` : ''}</span>}>
            {v.recent.length ? (
              <div className="ad-table-wrap ad-mini-table">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Vaqt</th>
                      <th>Vosita</th>
                      <th>Model</th>
                      <th className="num">Kirdi</th>
                      <th className="num">Çiqdi</th>
                      <th className="num">Keş</th>
                      <th className="num">Narxi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.recent.map((c) => (
                      <tr key={c.id} className={c.fresh ? 'ad-ai-fresh' : ''}>
                        <td title={dateTime(c.at)}>{timeOnly(c.at)}</td>
                        <td>
                          {SOURCE[c.source] ?? c.source}
                          {!c.ok && <span className="ad-ai-tag">töxtatildi</span>}
                        </td>
                        <td className="ad-ai-mono">{c.model}</td>
                        <td className="num">{tokens(c.input)}</td>
                        <td className="num">{tokens(c.output)}</td>
                        <td className="num">{c.cacheRead || c.cacheWrite ? tokens(c.cacheRead + c.cacheWrite) : '—'}</td>
                        <td className="num">
                          <b>{money(c.usd)}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="ad-empty">Hali AI çaqiruvi bölmadi</p>
            )}
          </Card>

          <p className="ad-ai-note">
            <Cpu size={15} /> Hisob: har bir çaqiruvning tokenlari × Anthropic narxi (model böyiça, keş ham hisobda). Anthropic balansni API orqali bermaydi, şuning
            uçun pul qöşganda Konsoldagi «Organization credits» raqamini bu yerga bir marta kiriting. Şu API kalit boşqa loyihada ham işlatilsa, uning sarfi bu yerda
            körinmaydi — Konsoldagi qoldiq kamroq böladi.
          </p>
        </>
      )}
    </div>
  )
}

/** The summary with one live call added on top (the next full reload replaces it anyway). */
function addCall(v, c) {
  if (v.recent.some((r) => r.id === c.id)) return v
  const add = (s) => (s ? { ...s, usd: s.usd + c.usd, calls: s.calls + 1, tokens: (s.tokens ?? 0) + c.input + c.output + c.cacheRead + c.cacheWrite } : s)
  const day = new Date(c.at).toISOString().slice(0, 10)
  const days = v.days.some((d) => d.day === day) ? v.days.map((d) => (d.day === day ? { ...d, usd: d.usd + c.usd, calls: d.calls + 1 } : d)) : [...v.days, { day, usd: c.usd, calls: 1 }]
  const bump = (list, key, field) => {
    const found = list.some((x) => x[field] === key)
    const next = found ? list.map((x) => (x[field] === key ? { ...x, usd: x.usd + c.usd, calls: x.calls + 1 } : x)) : [...list, { [field]: key, usd: c.usd, calls: 1 }]
    return next.sort((a, b) => b.usd - a.usd)
  }
  const spent = add(v.spentSinceAnchor)
  return {
    ...v,
    spentSinceAnchor: spent,
    remaining: v.anchor ? Math.round((v.anchor.usd - spent.usd) * 1e6) / 1e6 : null,
    today: add(v.today),
    month: add(v.month),
    days,
    bySource: bump(v.bySource, c.source, 'source'),
    byModel: bump(v.byModel, c.model, 'model'),
    recent: [{ ...c, fresh: true }, ...v.recent.map((r) => ({ ...r, fresh: false }))].slice(0, 30),
  }
}

function SpendList({ items }) {
  if (!items.length) return <p className="ad-empty">Hozirça sarf yöq</p>
  const max = Math.max(...items.map((i) => i.usd), 1e-9)
  return (
    <div className="ad-bars">
      {items.map((it) => (
        <div className="ad-bar" key={it.key}>
          <div className="ad-bar-row">
            <span className="ad-bar-label">
              <span className={`ad-bar-text ${it.mono ? 'ad-ai-mono' : ''}`}>{it.label}</span>
            </span>
            <span className="ad-bar-val">
              <span className="ad-bar-pct">{fmt(it.calls)} ta</span>
              {money(it.usd)}
            </span>
          </div>
          <div className="ad-bar-track">
            <div className="ad-bar-fill" style={{ width: `${Math.max(1.5, (it.usd / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function AnchorForm({ initial, onCancel, onSaved }) {
  const [val, setVal] = useState(initial != null ? String(initial) : '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const input = useRef(null)
  useEffect(() => input.current?.focus(), [])
  const num = Number(String(val).replace(',', '.').replace(/[$\s]/g, ''))
  const ok = val !== '' && Number.isFinite(num) && num >= 0

  const save = async (e) => {
    e.preventDefault()
    if (!ok) return
    setBusy(true)
    setErr(null)
    try {
      onSaved(await admin.setAiBalance(num))
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ad-ai-form" onSubmit={save}>
      <p className="ad-ai-hero-foot">
        platform.claude.com → Dashboard → <b>Organization credits</b> dagi raqamni yozing. Şu daqiqadan boşlab har bir AI çaqiruvi undan ayirib boriladi.
      </p>
      <div className="ad-ai-form-row">
        <span className="ad-ai-dollar">$</span>
        <input ref={input} className="ad-input" inputMode="decimal" placeholder="4.97" value={val} onChange={(e) => setVal(e.target.value)} />
        <button className="ad-btn ad-btn-primary" disabled={!ok || busy}>
          <Save size={14} /> {busy ? 'Saqlanmoqda…' : 'Saqlaş'}
        </button>
        {onCancel && (
          <button type="button" className="ad-btn" onClick={onCancel}>
            <X size={14} />
          </button>
        )}
      </div>
      {err && <p className="ad-ai-note bad">{err}</p>}
    </form>
  )
}
