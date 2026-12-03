// «Originallik»: the Originality suite's settings (prices, free limits, size limits, models,
// retention, the API price table for the cost numbers) and its statistics: runs, users, coins,
// API cost, errors.
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Bot, CheckCircle2, Coins, DollarSign, FileSearch, PenLine, Save, ShieldCheck, Undo2, Users, XCircle } from 'lucide-react'
import { admin } from './api.js'
import { AreaChart } from './charts.jsx'
import { dateTime, dayLabel, fmt } from './format.js'
import { Card, ErrorBox, Kpi, PageHead, RangePicker, RefreshButton, useLoad } from './parts.jsx'
import './promocodes.css'

const KINDS = [
  ['plagiarism', 'Plagiat tekşiruvi', FileSearch],
  ['ai', 'AI detektor', Bot],
  ['humanize', 'Qalam Humanizer', PenLine],
]
const ERRORS = {
  SEARCH_KEY: 'Qidiruv API kaliti notöğri',
  SEARCH_QUOTA: 'Qidiruv API limiti tugagan',
  SEARCH_FAILED: 'Qidiruv API javob bermadi',
  AI_REFUSED: 'AI rad etdi',
  AI_BAD_ANSWER: 'AI javobi notöğri / töliq emas',
  INTERRUPTED: 'Server qayta işga tuşdi',
  FAILED: 'Boşqa xato (logni körish kerak)',
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const usd = (x) => `$${(x ?? 0).toFixed((x ?? 0) < 1 ? 3 : 2)}`

export default function OriginalityPage() {
  const [days, setDays] = useState(30)
  const { data, error, busy, reload } = useLoad(() => admin.originality(days), [days])
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    if (data && !draft) setDraft(data.settings)
  }, [data, draft])

  const dirty = draft && data && !same(draft, data.settings)
  const set = (part, patch) => setDraft((d) => ({ ...d, [part]: { ...d[part], ...patch } }))

  const save = async (next = draft) => {
    setSaving(true)
    setMsg(null)
    try {
      const r = await admin.saveOriginality(next)
      setDraft(r.settings)
      setMsg({ ok: true, text: 'Saqlandi — yangi narx va limitlar darhol kuçga kirdi.' })
      reload()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const by = Object.fromEntries((data?.byKind ?? []).map((k) => [k.kind, k]))
  const total = (data?.byKind ?? []).reduce(
    (a, k) => ({ runs: a.runs + k.runs, failed: a.failed + k.failed, coins: a.coins + k.coins, usd: a.usd + k.apiUsd, users: Math.max(a.users, k.users) }),
    { runs: 0, failed: 0, coins: 0, usd: 0, users: 0 },
  )
  const chart = useMemo(() => {
    const map = new Map()
    for (const d of data?.daily ?? []) map.set(d.day, (map.get(d.day) ?? 0) + d.runs)
    return [...map.entries()].map(([day, value]) => ({ label: dayLabel(day), sub: dayLabel(day), value }))
  }, [data?.daily])
  const I = data?.integrations

  return (
    <div className="ad-page ad-promos">
      <PageHead title="Originallik" sub="Plagiat tekşiruvi, AI detektor va Humanizer: narxlar, limitlar, integratsiyalar va statistika">
        <RangePicker days={days} onChange={setDays} />
        <RefreshButton onClick={reload} busy={busy} />
      </PageHead>
      {error && !data && <ErrorBox error={error} onRetry={reload} />}

      {I && (
        <Card title="Integratsiyalar" sub="API kalitlari faqat server .env faylida turadi (panelda körsatilmaydi)">
          <div className="ad-or-integrations">
            <Integration ok={Boolean(I.search)} name="Qidiruv API (plagiat)" detail={I.search ? `ulangan: ${I.search}` : 'SERPER_API_KEY yoki BRAVE_SEARCH_API_KEY qöyilmagan — plagiat tekşiruvi foydalanuvçilarga «ulanmagan» deb körinadi'} />
            <Integration ok={I.ai} name="Claude API (AI detektor, Humanizer)" detail={I.ai ? `standart modellar: detektor ${I.aiModels?.detect}, humanizer ${I.aiModels?.humanize}` : 'ANTHROPIC_API_KEY qöyilmagan'} />
            <Integration ok name="Fon navbati" detail={`bir vaqtda ${I.concurrency} ta tekşiruv (ORIGINALITY_CONCURRENCY)`} />
          </div>
        </Card>
      )}

      {data && (
        <div className="ad-kpis">
          <Kpi label="Tekşiruvlar" icon={ShieldCheck} value={fmt(total.runs)} foot={`${fmt(total.failed)} ta xato · oxirgi ${days} kun`} spark={chart.map((c) => c.value)} accent />
          <Kpi label="Foydalanuvçilar" icon={Users} value={fmt(total.users)} foot="eñ faol vosita böyiça" />
          <Kpi label="Yeçilgan coin" icon={Coins} value={fmt(total.coins)} foot="faqat muvaffaqiyatli tekşiruvlar" />
          <Kpi label="API xarajati" icon={DollarSign} value={usd(total.usd)} foot="qidiruv + Claude tokenlari (taxminiy)" />
        </div>
      )}

      {data && (
        <div className="ad-grid-2 ad-grid-wide">
          <Card title="Kunlar kesimida" sub={`Oxirgi ${days} kun`}>
            <AreaChart data={chart.length ? chart : [{ label: '—', sub: '—', value: 0 }]} name="ta tekşiruv" height={220} id="originality" />
          </Card>
          <Card title="Vositalar böyiça">
            <div className="ad-table-wrap ad-mini-table">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Vosita</th>
                    <th>Jami</th>
                    <th>Xato</th>
                    <th>Bepul</th>
                    <th>Coin</th>
                    <th>API $</th>
                    <th>Ört. vaqt</th>
                  </tr>
                </thead>
                <tbody>
                  {KINDS.map(([k, label]) => {
                    const x = by[k] ?? {}
                    return (
                      <tr key={k}>
                        <td>{label}</td>
                        <td>{fmt(x.runs)}</td>
                        <td>{fmt(x.failed)}</td>
                        <td>{fmt(x.free)}</td>
                        <td>{fmt(x.coins)}</td>
                        <td>{usd(x.apiUsd)}</td>
                        <td>{x.avgMs ? `${(x.avgMs / 1000).toFixed(1)} s` : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="ad-pr-empty">
              Qidiruv sörovlari: {fmt(by.plagiarism?.queries)} · tokenlar: {fmt((by.ai?.tokensIn ?? 0) + (by.humanize?.tokensIn ?? 0))} kiriş /{' '}
              {fmt((by.ai?.tokensOut ?? 0) + (by.humanize?.tokensOut ?? 0))} çiqiş · qaytarilgan coin: {fmt(KINDS.reduce((a, [k]) => a + (by[k]?.refunded ?? 0), 0))}
            </p>
          </Card>
        </div>
      )}

      {draft && (
        <div className="ad-grid-2">
          {KINDS.map(([k, label, Icon]) => (
            <ToolEditor key={k} kind={k} label={label} icon={Icon} v={draft[k]} onChange={(p) => set(k, p)} />
          ))}
          <Card title="Umumiy" sub="PDF hisobot, saqlaş muddati va API narxlari (statistika uçun)">
            <label className="ad-or-check">
              <input type="checkbox" checked={draft.pdf.premiumOnly} onChange={(e) => set('pdf', { premiumOnly: e.target.checked })} />
              PDF hisobot faqat premium (bir marta coin sotib olgan) foydalanuvçilarga
            </label>
            <Num label="Hisobotlar saqlanadi (kun)" hint="Keyin matn va natija avtomatik öçiriladi, faqat raqamlar qoladi" value={draft.retentionDays} min={1} max={365} onChange={(n) => setDraft((d) => ({ ...d, retentionDays: n }))} />
            <Num label="Qidiruv narxi, $ / 1 000 sörov" value={draft.apiPrices.searchPer1000} min={0} max={1000} step={0.1} onChange={(n) => setDraft((d) => ({ ...d, apiPrices: { ...d.apiPrices, searchPer1000: n } }))} />
            {Object.entries(draft.apiPrices.models).map(([m, p]) => (
              <div className="ad-or-row" key={m}>
                <span className="ad-or-model">{m}</span>
                <Num label="$ / 1M kiriş" value={p.in} min={0} max={1000} step={0.05} onChange={(n) => setDraft((d) => ({ ...d, apiPrices: { ...d.apiPrices, models: { ...d.apiPrices.models, [m]: { ...p, in: n } } } }))} />
                <Num label="$ / 1M çiqiş" value={p.out} min={0} max={1000} step={0.05} onChange={(n) => setDraft((d) => ({ ...d, apiPrices: { ...d.apiPrices, models: { ...d.apiPrices.models, [m]: { ...p, out: n } } } }))} />
              </div>
            ))}
          </Card>
        </div>
      )}

      {draft && (dirty || msg) && (
        <div className={`ad-pr-bar ${msg && !dirty ? (msg.ok ? 'ok' : 'bad') : ''}`}>
          <span>{dirty ? 'Saqlanmagan özgarişlar bor' : msg?.text}</span>
          {dirty ? (
            <span className="ad-pr-bar-tools">
              <button className="ad-btn" onClick={() => setDraft(data.settings)} disabled={saving}>
                <Undo2 size={15} /> Bekor qiliş
              </button>
              <button className="ad-btn ad-btn-primary" onClick={() => save()} disabled={saving}>
                {saving ? <span className="ad-spin" /> : <Save size={15} />} Saqlaş
              </button>
            </span>
          ) : (
            <button className="ad-btn" onClick={() => setMsg(null)}>
              Yopiş
            </button>
          )}
        </div>
      )}

      {data && (
        <div className="ad-grid-2 ad-grid-wide">
          <Card title="Xatolar" sub="Qaysi sababdan tekşiruvlar tugamadi (coin avtomatik qaytarilgan)">
            {!data.errors.length ? (
              <p className="ad-pr-empty">Bu davrda xato bölmadi</p>
            ) : (
              <ul className="ad-or-errors">
                {data.errors.map((e) => (
                  <li key={`${e.kind}-${e.code}`}>
                    <AlertTriangle size={15} />
                    <span>
                      <b>{ERRORS[e.code] ?? e.code}</b> · {KINDS.find(([k]) => k === e.kind)?.[1]}
                    </span>
                    <strong>{fmt(e.n)}</strong>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Oxirgi xatolar" sub="Matn körsatilmaydi — faqat kim, qaçon, nima">
            {!data.recentFailures.length ? (
              <p className="ad-pr-empty">Hozirça böş</p>
            ) : (
              <div className="ad-table-wrap ad-mini-table">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Vaqt</th>
                      <th>Foydalanuvçi</th>
                      <th>Vosita</th>
                      <th>Sabab</th>
                      <th>Coin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentFailures.map((f) => (
                      <tr key={f.id}>
                        <td>{dateTime(f.createdAt)}</td>
                        <td>{f.user || f.email || '—'}</td>
                        <td>{KINDS.find(([k]) => k === f.kind)?.[1]}</td>
                        <td>{ERRORS[f.code] ?? f.code}</td>
                        <td>{f.cost ? `${f.cost}${f.refunded ? ' (qaytarildi)' : ''}` : 'bepul'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}

function Integration({ ok, name, detail }) {
  return (
    <div className={`ad-or-int ${ok ? 'ok' : 'off'}`}>
      {ok ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
      <div>
        <b>{name}</b>
        <span>{detail}</span>
      </div>
    </div>
  )
}

function Num({ label, hint, value, onChange, min, max, step = 1 }) {
  return (
    <label className="ad-field ad-or-num">
      <span>{label}</span>
      <input className="ad-input" type="number" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
      {hint && <small>{hint}</small>}
    </label>
  )
}

function ToolEditor({ kind, label, icon: Icon, v, onChange }) {
  return (
    <Card
      title={
        <span className="ad-or-title">
          <Icon size={17} /> {label}
        </span>
      }
      sub={kind === 'plagiarism' ? 'Narx söz soniga qarab: 1 000 söz uçun N coin' : kind === 'ai' ? 'Bepul kunlik limit, keyin coin' : 'Matn hajmiga qarab coin'}
      right={
        <button type="button" role="switch" aria-checked={v.enabled} aria-label={v.enabled ? 'Öçiriş' : 'Yoqiş'} className={`ad-pr-switch ${v.enabled ? 'on' : ''}`} onClick={() => onChange({ enabled: !v.enabled })}>
          <span />
        </button>
      }
    >
      <div className="ad-or-fields">
        <Num label="Coin / 1 000 söz" hint="0 — bepul" value={v.per1000} min={0} max={10000} onChange={(n) => onChange({ per1000: n })} />
        <Num label="Eñ kam narx (coin)" value={v.min} min={0} max={10000} onChange={(n) => onChange({ min: n })} />
        <Num label="Bepul / kun (oddiy)" value={v.freeDaily} min={0} max={1000} onChange={(n) => onChange({ freeDaily: n })} />
        <Num label="Bepul / kun (premium)" value={v.premiumFreeDaily} min={0} max={1000} onChange={(n) => onChange({ premiumFreeDaily: n })} />
        <Num label="Eñ köp söz" value={v.maxWords} min={100} max={50000} step={100} onChange={(n) => onChange({ maxWords: n })} />
        {kind === 'plagiarism' && <Num label="Qidiruv sörovlari (max)" hint="Bitta tekşiruvga" value={v.maxQueries} min={1} max={200} onChange={(n) => onChange({ maxQueries: n })} />}
        {kind === 'plagiarism' && <Num label="Öqiladigan sahifalar (max)" value={v.maxPages} min={1} max={60} onChange={(n) => onChange({ maxPages: n })} />}
        {kind !== 'plagiarism' && (
          <label className="ad-field ad-or-num">
            <span>Model</span>
            <select className="ad-input" value={v.model} onChange={(e) => onChange({ model: e.target.value })}>
              <option value="">Standart (server sozlamasi)</option>
              <option value="claude-haiku-5-5">Claude Haiku 5.5 — eñ arzon</option>
              <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
              <option value="claude-opus-5-5">Claude Opus 5.5 — eñ sifatli</option>
            </select>
          </label>
        )}
      </div>
    </Card>
  )
}
