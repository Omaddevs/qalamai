// «Integratsiya» — Instagram auto-replies for our own accounts.
// The account is connected with Instagram Login: the username and password are typed on instagram.com
// (like Chatplace), the server keeps only the access token. A chat-bot: keyword in a comment / DM →
// greeting with a button in Direct → (follow check) → the link; public answers under the comment, a reminder.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronLeft, Copy, ExternalLink, ImagePlus, Instagram, Link2, MessageCircle, Pencil, Plus, RefreshCw, Send, Trash2, X } from 'lucide-react'
import { admin } from './api.js'
import { Card, ErrorBox, PageHead, Segmented, useLoad } from './parts.jsx'
import { PageSkeleton } from './AdminApp.jsx'
import { IG_BUTTON_MAX, IG_KEYWORD_MAX, IG_KEYWORDS_MAX, IG_REMIND_MINUTES, IG_REPLIES_MAX, IG_REPLY_MAX, IG_RULE_NAME_MAX, IG_TEXT_MAX, igRuleDefaults } from '../../shared/instagram.js'
import './integrations.css'

const when = (d) => (d ? new Date(d).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')
const clone = (o) => JSON.parse(JSON.stringify(o))

export default function Integrations() {
  const { data, error, busy, reload } = useLoad(() => admin.instagram(), [])
  const [editing, setEditing] = useState(null) // null | 'new' | rule
  const [banner, setBanner] = useState(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.get('ig') === 'ok') return { ok: true, text: `@${q.get('user') ?? ''} muvaffaqiyatli ulandi` }
    if (q.get('ig') === 'error') return { ok: false, text: `Ulanmadi: ${q.get('msg') ?? 'nomaʼlum xato'}` }
    return null
  })
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
  }, [])

  if (!data && busy) return <PageSkeleton />
  if (error && !data) return <div className="ad-page"><ErrorBox error={error} onRetry={reload} /></div>

  if (editing) {
    return (
      <RuleEditor
        rule={editing === 'new' ? null : editing}
        accounts={data.accounts}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          reload()
        }}
      />
    )
  }

  const ready = data.app.appId && data.app.hasSecret
  return (
    <div className="ad-page ig-page">
      <PageHead title="Integratsiya" sub="Instagram: izohdagi yoki Direct'dagi kalit söz → Direct'ga avtomatik xabar va havola">
        <button className={`ad-icon ad-icon-line ${busy ? 'spinning' : ''}`} onClick={reload} aria-label="Yangilaş" title="Yangilaş">
          <RefreshCw size={16} />
        </button>
      </PageHead>
      {banner && (
        <div className={`ig-banner ${banner.ok ? 'ok' : 'bad'}`}>
          {banner.ok ? <Check size={16} /> : <X size={16} />}
          <span>{banner.text}</span>
          <button className="ad-icon" onClick={() => setBanner(null)} aria-label="Yopiş"><X size={14} /></button>
        </div>
      )}
      <Accounts data={data} ready={ready} reload={reload} />
      <Rules data={data} reload={reload} onEdit={setEditing} />
      <Activity runs={data.runs} events={data.events} />
      <Setup app={data.app} open={!ready} onSaved={reload} />
    </div>
  )
}

/* ───────── accounts ───────── */

function Accounts({ data, ready, reload }) {
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const connect = async () => {
    setBusy('connect')
    setErr('')
    try {
      const { url } = await admin.connectInstagram()
      window.location.href = url
    } catch (e) {
      setErr(e.message)
      setBusy('')
    }
  }
  const act = async (id, fn) => {
    setBusy(id)
    setErr('')
    try {
      await fn()
      reload()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy('')
    }
  }
  return (
    <Card
      title="Instagram akkauntlar"
      sub="Login va parol Instagram'ning öz sahifasida kiritiladi — bizda faqat ruxsat kaliti (token) şifrlangan holda saqlanadi"
      right={
        <button className="ad-btn ad-btn-primary ig-connect" onClick={connect} disabled={!ready || busy === 'connect'} title={ready ? '' : 'Avval pastdagi Meta ilovasi kalitlarini saqlang'}>
          {busy === 'connect' ? <span className="ad-spin" /> : <Instagram size={16} />} Akkaunt ulaş
        </button>
      }
    >
      {err && <p className="ad-error ig-pad">{err}</p>}
      {!data.accounts.length ? (
        <div className="ig-empty">
          <Instagram size={28} />
          <p>{ready ? 'Hali akkaunt ulanmagan. «Akkaunt ulaş»ni bosing — Instagram oynasi oçiladi, u yerda login va parolingizni kiritasiz.' : 'Avval pastdagi «Meta ilovasi» bölimida App ID va App Secret kiriting.'}</p>
        </div>
      ) : (
        <div className="ig-accounts">
          {data.accounts.map((a) => (
            <div key={a.id} className="ig-account">
              <IgAvatar src={a.pictureUrl} name={a.username} size={44} />
              <div className="ig-account-main">
                <b>@{a.username}</b>
                <span>{a.name || a.accountType || 'Instagram'}</span>
                <div className="ig-tags">
                  <span className={`ad-badge sm ${a.subscribed ? 'ok' : 'danger'}`}>{a.subscribed ? 'Webhook yoqiq' : 'Webhook öçiq'}</span>
                  <span className={`ad-badge sm ${a.tokenOk ? 'muted' : 'danger'}`}>{a.tokenOk ? `Kalit ${when(a.tokenExpiresAt)} gaça` : 'Kalit yaroqsiz — qayta ulang'}</span>
                  <span className="ad-badge sm muted">Oxirgi hodisa: {when(a.lastEventAt)}</span>
                </div>
              </div>
              <div className="ig-account-acts">
                <button className="ad-btn ad-btn-sm" disabled={busy === a.id} onClick={() => act(a.id, () => admin.igResubscribe(a.id))} title="Izoh va xabar hodisalarini qayta yoqiş">
                  <RefreshCw size={14} /> Webhook
                </button>
                <button
                  className="ad-btn ad-btn-sm ad-btn-danger"
                  disabled={busy === a.id}
                  onClick={() => window.confirm(`@${a.username} uzilsinmi? Uning çat-botlari ham öçiriladi.`) && act(a.id, () => admin.igRemoveAccount(a.id))}
                >
                  <Trash2 size={14} /> Uziş
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function IgAvatar({ src, name, size = 36 }) {
  const [ok, setOk] = useState(Boolean(src))
  return ok ? (
    <img className="ig-avatar" src={src} alt="" width={size} height={size} style={{ width: size, height: size }} onError={() => setOk(false)} referrerPolicy="no-referrer" />
  ) : (
    <span className="ig-avatar ig-avatar-x" style={{ width: size, height: size, fontSize: size * 0.4 }}>{(name || '?').slice(0, 1).toUpperCase()}</span>
  )
}

/* ───────── chat-bots ───────── */

const TRIGGER_LABEL = { comment: 'Izoh', dm: 'Direct xabar', share: 'Ulaşilgan post' }

function Rules({ data, reload, onEdit }) {
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const accs = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts])
  const act = async (id, fn) => {
    setBusy(id)
    setErr('')
    try {
      await fn()
      reload()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy('')
    }
  }
  return (
    <Card
      title="Kalit sözli çat-botlar"
      sub="Bir nečta bölsa, birinçi mos kelgani işlaydi"
      right={
        <button className="ad-btn ad-btn-sm" onClick={() => onEdit('new')} disabled={!data.accounts.length}>
          <Plus size={15} /> Yangi çat-bot
        </button>
      }
    >
      {err && <p className="ad-error ig-pad">{err}</p>}
      {!data.rules.length ? (
        <div className="ig-empty">
          <MessageCircle size={28} />
          <p>{data.accounts.length ? 'Hali çat-bot yöq. «Yangi çat-bot» bilan kalit sözlar va xabarlarni sozlang.' : 'Avval Instagram akkauntni ulang.'}</p>
        </div>
      ) : (
        <div className="ig-rules">
          {data.rules.map((r) => {
            const s = r.stats
            return (
              <div key={r.id} className={`ig-rule ${r.active ? '' : 'off'}`}>
                <div className="ig-rule-top">
                  <Toggle on={r.active} disabled={busy === r.id} onChange={(v) => act(r.id, () => admin.igToggleRule(r.id, v))} />
                  <div className="ig-rule-title">
                    <b>{r.name}</b>
                    <span>
                      @{accs.get(r.accountId)?.username ?? '—'} · {Object.entries(r.triggers).filter(([, v]) => v).map(([k]) => TRIGGER_LABEL[k]).join(', ')}
                      {r.followCheck ? ' · obuna tekşiriladi' : ''}
                      {r.mediaScope === 'selected' ? ` · ${r.mediaIds.length} ta post` : ''}
                    </span>
                  </div>
                  <button className="ad-icon ad-icon-line" onClick={() => onEdit(r)} aria-label="Tahrirlaş" title="Tahrirlaş"><Pencil size={15} /></button>
                  <button className="ad-icon ad-icon-line" disabled={busy === r.id} onClick={() => window.confirm(`«${r.name}» öçirilsinmi?`) && act(r.id, () => admin.igDeleteRule(r.id))} aria-label="Öçiriş" title="Öçiriş"><Trash2 size={15} /></button>
                </div>
                <div className="ig-kw">
                  {r.match === 'any' ? <span className="ig-chip any">Har qanday izoh</span> : r.keywords.map((k) => <span key={k} className="ig-chip">{k}</span>)}
                  {r.exact && r.match !== 'any' && <span className="ig-chip any">aniq moslik</span>}
                </div>
                <div className="ig-funnel">
                  <Step n={s.total} label="Xabar yuborildi" />
                  <Step n={s.opened} label="Tugmani bosdi" of={s.total} />
                  <Step n={s.sent} label="Havola oldi" of={s.total} />
                  <Step n={s.clicked} label="Havolaga ötdi" of={s.total} />
                  {s.failed > 0 && <Step n={s.failed} label="Xato" bad />}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

function Step({ n, label, of, bad }) {
  return (
    <div className={`ig-step ${bad ? 'bad' : ''}`}>
      <b>{n}</b>
      <span>{label}{of ? ` · ${Math.round((n / of) * 100)}%` : ''}</span>
    </div>
  )
}

function Toggle({ on, onChange, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className={`ig-switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  )
}

/* ───────── activity ───────── */

const STAGE = { greeted: ['Salom yuborildi', 'muted'], waiting: ['Obunani kutyapti', 'gold'], sent: ['Havola yuborildi', 'ok'], failed: ['Xato', 'danger'] }
const SOURCE = { comment: 'Izoh', dm: 'Direct', share: 'Ulaşilgan post' }

function Activity({ runs, events }) {
  const [tab, setTab] = useState('runs')
  return (
    <Card title="Faollik" sub="Oxirgi odamlar va serverga kelgan hodisalar (sozlaşni tekşiriş uçun qulay)" right={<Segmented value={tab} onChange={setTab} options={[{ value: 'runs', label: 'Odamlar' }, { value: 'events', label: 'Hodisalar' }]} />}>
      {tab === 'runs' ? (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr><th>Kim</th><th>Qayerdan</th><th>Matn</th><th>Çat-bot</th><th>Holat</th><th>Vaqt</th></tr>
            </thead>
            <tbody>
              {!runs.length && <tr className="ad-empty-row"><td colSpan={6}>Hali hech kim yözmadi</td></tr>}
              {runs.map((r) => {
                const [label, tone] = STAGE[r.stage] ?? [r.stage, 'muted']
                return (
                  <tr key={r.id}>
                    <td>{r.username ? <a className="ad-link" href={`https://instagram.com/${r.username}`} target="_blank" rel="noreferrer">@{r.username}</a> : <span className="ad-muted">{r.igUserId}</span>}</td>
                    <td>{SOURCE[r.source] ?? r.source}</td>
                    <td className="ig-cell-text">{r.text}</td>
                    <td>{r.ruleName ?? '—'}</td>
                    <td>
                      <span className={`ad-badge sm ${tone}`} title={r.error ?? ''}>{label}</span>
                      {r.clickedAt && <span className="ad-badge sm ok ig-ml">Bosdi</span>}
                      {r.remindedAt && <span className="ad-badge sm muted ig-ml">Eslatildi</span>}
                    </td>
                    <td className="ad-nowrap">{when(r.createdAt)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="ig-events">
          {!events.length && <li className="ad-muted">Server qayta işga tuşgandan beri hodisa yöq. Postga izoh yozib sinab köring.</li>}
          {events.map((e, i) => (
            <li key={i} className={`k-${e.kind}`}>
              <time>{when(e.at)}</time>
              <span>{e.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ───────── Meta app ───────── */

function Setup({ app, open, onSaved }) {
  const [show, setShow] = useState(open)
  const [appId, setAppId] = useState(app.appId)
  const [secret, setSecret] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      await admin.saveInstagramApp({ appId: appId.trim(), ...(secret.trim() ? { appSecret: secret.trim() } : {}) })
      setSecret('')
      setMsg({ ok: true, text: 'Saqlandi' })
      onSaved()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card
      title="Meta ilovasi"
      sub="Bir marta sozlanadi: Instagram API ruxsati şu ilova orqali beriladi"
      right={<button className="ad-btn ad-btn-sm" onClick={() => setShow((s) => !s)}>{show ? 'Yopiş' : 'Oçiş'}</button>}
    >
      {show && (
        <div className="ig-setup">
          <ol className="ig-howto">
            <li>
              Instagram akkauntingiz <b>Professional</b> (Business yoki Creator) bölsin. <a className="ad-link" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps <ExternalLink size={12} /></a> → <b>Create app</b> → <b>Instagram</b> mahsulotini qöşing → <b>API setup with Instagram login</b>.
            </li>
            <li>
              Ösha sahifadagi <b>Instagram app ID</b> va <b>Instagram app secret</b>ni bu yerga kiriting.
              <form className="ig-appform" onSubmit={save}>
                <label className="ad-field">
                  <span>Instagram app ID</span>
                  <input className="ad-input" value={appId} onChange={(e) => setAppId(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="123456789012345" />
                </label>
                <label className="ad-field">
                  <span>Instagram app secret {app.hasSecret && <em className="ad-muted">(saqlangan — özgartiriş uçun yangisini yozing)</em>}</span>
                  <input className="ad-input" type="password" value={secret} onChange={(e) => setSecret(e.target.value.trim())} autoComplete="off" placeholder={app.hasSecret ? '••••••••••••' : 'a1b2c3…'} />
                </label>
                <button className="ad-btn ad-btn-primary" disabled={busy || !/^\d{5,}$/.test(appId) || (!app.hasSecret && !secret)}>{busy ? <span className="ad-spin" /> : 'Saqlaş'}</button>
                {msg && <p className={msg.ok ? 'ad-success' : 'ad-error'}>{msg.text}</p>}
              </form>
            </li>
            <li>
              <b>Set up Instagram business login</b> → <b>Business login settings</b> → <b>OAuth redirect URIs</b>:
              <CopyLine text={app.redirectUri} />
            </li>
            <li>
              <b>Configure webhooks</b>: Callback URL va Verify token'ni kiriting, <b>Verify and save</b> bosing, keyin <code>comments</code>, <code>messages</code>, <code>messaging_postbacks</code> maydonlariga obuna böling.
              <CopyLine label="Callback URL" text={app.webhookUrl} />
              {app.verifyToken ? <CopyLine label="Verify token" text={app.verifyToken} /> : <p className="ad-hint">Verify token App ID saqlangandan keyin paydo böladi.</p>}
            </li>
            <li>
              <b>App roles → Roles</b>: Instagram akkauntingizni <b>Instagram Tester</b> qilib qöşing va Instagram ilovasida taklifni qabul qiling. Haqiqiy izohlar kelişi uçun ilovani <b>Live</b> rejimiga ötkazing (Meta talab qilsa, <code>instagram_business_manage_comments</code> / <code>…_messages</code> uçun App Review'dan ötiladi).
            </li>
            <li>Tepadagi <b>Akkaunt ulaş</b> tugmasini bosing — Instagram oynasida login/parol bilan kiring va ruxsat bering.</li>
          </ol>
        </div>
      )}
    </Card>
  )
}

function CopyLine({ label, text }) {
  const [done, setDone] = useState(false)
  return (
    <div className="ig-copy">
      {label && <span>{label}</span>}
      <code>{text}</code>
      <button type="button" className="ad-icon ad-icon-line" onClick={() => navigator.clipboard.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 1200)))} aria-label="Nusxa oliş" title="Nusxa oliş">
        {done ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  )
}

/* ───────── editor (3 steps + phone preview) ───────── */

function toForm(rule, accounts) {
  if (rule) {
    const { id, stats, createdAt, updatedAt, ...rest } = clone(rule)
    return rest
  }
  const acc = accounts[0]
  return { ...igRuleDefaults(acc?.username ?? ''), accountId: acc?.id ?? '' }
}

function checkStep(f, step) {
  if (step === 1) {
    if (!f.triggers.comment && !f.triggers.dm && !f.triggers.share) return 'Kamida bitta işga tuşiriş şartini tanlang'
    if (f.match === 'keywords' && (f.triggers.comment || f.triggers.dm) && !f.keywords.length) return 'Kamida bitta kalit söz kiriting'
    if (f.triggers.comment && f.mediaScope === 'selected' && !f.mediaIds.length) return 'Kamida bitta post tanlang'
  }
  if (step === 2) {
    const { greeting, notFollowing, final } = f.steps
    if (!greeting.text.trim() || !greeting.button.trim()) return 'Salomlaşuv xabari va tugma nomini yozing'
    if (f.followCheck && (!notFollowing.text.trim() || !notFollowing.button.trim())) return '«Agar obuna bölmasa» xabari va tugmasini yozing'
    if (!final.text.trim() || !final.button.trim()) return 'Havola xabari va tugma nomini yozing'
    if (!/^https?:\/\/\S+\.\S+/.test(final.url.trim())) return 'Havola https:// bilan boşlansin'
  }
  if (step === 3) {
    if (!f.name.trim()) return 'Çat-bot nomini yozing'
    if (f.commentReplies.enabled && !f.commentReplies.texts.some((t) => t.trim())) return 'Izohga javob matnini yozing yoki uni öçiring'
    if (f.reminder.enabled && !f.reminder.text.trim()) return 'Eslatma matnini yozing yoki uni öçiring'
  }
  return ''
}

function RuleEditor({ rule, accounts, onClose, onSaved }) {
  const [f, setF] = useState(() => toForm(rule, accounts))
  const [step, setStep] = useState(1)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState('comment')
  const set = (patch) => setF((p) => ({ ...p, ...patch }))
  const setStepMsg = (k, patch) => setF((p) => ({ ...p, steps: { ...p.steps, [k]: { ...p.steps[k], ...patch } } }))
  const acc = accounts.find((a) => a.id === f.accountId) ?? accounts[0]
  const go = (n) => {
    if (n > step) {
      const e = checkStep(f, step)
      if (e) return setErr(e)
    }
    setErr('')
    setStep(n)
    setView(n === 2 ? 'dm' : n === 3 ? 'comment' : view)
    document.querySelector('.ig-ed-form')?.scrollTo({ top: 0 })
  }
  const save = async () => {
    for (const s of [1, 2, 3]) {
      const e = checkStep(f, s)
      if (e) return (setStep(s), setErr(e))
    }
    setBusy(true)
    setErr('')
    const body = {
      ...f,
      name: f.name.trim(),
      steps: { ...f.steps, final: { ...f.steps.final, url: f.steps.final.url.trim() } },
      commentReplies: { ...f.commentReplies, texts: f.commentReplies.texts.filter((t) => t.trim()) },
    }
    delete body.active
    try {
      if (rule) await admin.igUpdateRule(rule.id, body)
      else await admin.igCreateRule(body)
      onSaved()
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="ad-page ig-editor">
      <button className="ig-back" onClick={onClose}><ArrowLeft size={18} /> Çiqiş</button>
      <div className="ig-ed-grid">
        <div className="ig-ed-form">
          <div className="ig-ed-head">
            <h1>Kalit sözli çat-bot</h1>
            <span>{step}-qadam 3-qadamdan</span>
          </div>
          <div className="ig-progress"><i style={{ width: `${(step / 3) * 100}%` }} /></div>

          {step === 1 && <StepTrigger f={f} set={set} accounts={accounts} />}
          {step === 2 && <StepMessages f={f} setStepMsg={setStepMsg} />}
          {step === 3 && <StepExtra f={f} set={set} />}

          {err && <p className="ad-error ig-err">{err}</p>}
          <div className="ig-ed-foot">
            {step > 1 && <button className="ad-btn" onClick={() => go(step - 1)}>Ortga</button>}
            {step < 3 ? (
              <button className="ad-btn ad-btn-primary" onClick={() => go(step + 1)}>Keyin</button>
            ) : (
              <button className="ad-btn ad-btn-primary" onClick={save} disabled={busy}>{busy ? <span className="ad-spin" /> : rule ? 'Yangilaş' : 'Saqlaş va yoqiş'}</button>
            )}
          </div>
        </div>
        <div className="ig-ed-preview">
          <Phone f={f} acc={acc} view={view} />
          <Segmented value={view} onChange={setView} options={[{ value: 'dm', label: 'Xabar' }, { value: 'comment', label: 'Izoh' }, { value: 'link', label: 'Ötiş' }]} />
        </div>
      </div>
    </div>
  )
}

function Check2({ on, onChange, icon: Icon, label }) {
  return (
    <button type="button" className={`ig-trigger ${on ? 'on' : ''}`} onClick={() => onChange(!on)} aria-pressed={on}>
      <Icon size={20} />
      <span>{label}</span>
      <i className="ig-box">{on && <Check size={14} strokeWidth={3} />}</i>
    </button>
  )
}

function StepTrigger({ f, set, accounts }) {
  const setTrig = (k, v) => set({ triggers: { ...f.triggers, [k]: v } })
  return (
    <>
      <h2>Akkauntni tanlaş</h2>
      <select className="ad-input ig-select" value={f.accountId} onChange={(e) => set({ accountId: e.target.value, mediaIds: [] })}>
        {accounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}
      </select>
      <div className="ig-row-toggle">
        <div>
          <b>Obunani tekşiriş</b>
          <span>Çat-bot akkauntga obuna bölişni tekşiradi</span>
        </div>
        <Toggle on={f.followCheck} onChange={(v) => set({ followCheck: v })} />
      </div>

      <h2>Işga tuşiriş şartlari</h2>
      <p className="ig-sub">Qaysi harakat çat-botni işga tuşiradi?</p>
      <div className="ig-triggers">
        <Check2 on={f.triggers.dm} onChange={(v) => setTrig('dm', v)} icon={MessageCircle} label="Direct'ga xabar" />
        <Check2 on={f.triggers.comment} onChange={(v) => setTrig('comment', v)} icon={MessageCircle} label="Reels yoki postga izoh" />
        <Check2 on={f.triggers.share} onChange={(v) => setTrig('share', v)} icon={Send} label="Direct'ga ulaşilgan publikatsiya" />
      </div>

      {(f.triggers.comment || f.triggers.dm) && (
        <>
          <div className="ig-radios">
            <label><input type="radio" checked={f.match === 'any'} onChange={() => set({ match: 'any' })} /> Har qanday izoh / xabar</label>
            <label><input type="radio" checked={f.match === 'keywords'} onChange={() => set({ match: 'keywords' })} /> Kalit söz bilan</label>
          </div>
          {f.match === 'keywords' && (
            <>
              <KeywordInput value={f.keywords} onChange={(keywords) => set({ keywords })} />
              <small className="ad-hint">Kalit sözlarni ajratiş uçun Enter yoki vergulni bosing. Lotin va kirill yozuvini alohida qöşing.</small>
              <label className="ig-check">
                <input type="checkbox" checked={f.exact} onChange={(e) => set({ exact: e.target.checked })} /> Aniq moslik
                <span className="ad-muted"> — izoh faqat şu sözning özi bölsa (öçiq bölsa, izoh içida uçrasa yetadi)</span>
              </label>
            </>
          )}
        </>
      )}

      {f.triggers.comment && (
        <>
          <Segmented value={f.mediaScope} onChange={(v) => set({ mediaScope: v })} options={[{ value: 'all', label: 'Barça publikatsiyalar' }, { value: 'selected', label: 'Tanlangan' }]} />
          {f.mediaScope === 'all' ? (
            <div className="ig-note">Avtomatlaştiriş barça postlar ostidagi izohlarni kuzatib boradi</div>
          ) : (
            <MediaPicker accountId={f.accountId} value={f.mediaIds} onChange={(mediaIds) => set({ mediaIds })} />
          )}
        </>
      )}
    </>
  )
}

function KeywordInput({ value, onChange }) {
  const [text, setText] = useState('')
  const add = (raw) => {
    const words = raw.split(',').map((w) => w.trim().slice(0, IG_KEYWORD_MAX)).filter(Boolean)
    if (!words.length) return
    const next = [...value]
    for (const w of words) if (!next.some((k) => k.toLowerCase() === w.toLowerCase()) && next.length < IG_KEYWORDS_MAX) next.push(w)
    onChange(next)
    setText('')
  }
  return (
    <div className="ig-kwinput" onClick={(e) => e.currentTarget.querySelector('input')?.focus()}>
      {value.map((k) => (
        <span key={k} className="ig-chip">
          {k}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== k))} aria-label={`${k} — olib taşlaş`}><X size={12} /></button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(text)
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
        }}
        onBlur={() => add(text)}
        placeholder={value.length ? '' : 'qalamai, qalam ai, калам…'}
      />
      {value.length > 0 && (
        <button type="button" className="ig-kw-clear" onClick={() => onChange([])} aria-label="Hammasini tozalaş"><X size={16} /></button>
      )}
    </div>
  )
}

function MediaPicker({ accountId, value, onChange }) {
  const { data, error, busy, reload } = useLoad(() => admin.igMedia(accountId), [accountId])
  if (busy && !data) return <div className="ig-note"><span className="ad-spin" /> Postlar yuklanmoqda…</div>
  if (error) return <div className="ig-note">{error.message} <button className="ad-btn ad-btn-sm" onClick={reload}>Qayta</button></div>
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  return (
    <div className="ig-media">
      {data.items.map((m) => (
        <button type="button" key={m.id} className={`ig-media-item ${value.includes(m.id) ? 'on' : ''}`} onClick={() => toggle(m.id)} title={m.caption}>
          {m.thumb ? <img src={m.thumb} alt="" referrerPolicy="no-referrer" /> : <span className="ig-media-ph">{m.type}</span>}
          {m.type === 'reel' && <em>Reels</em>}
          <i>{value.includes(m.id) && <Check size={14} strokeWidth={3} />}</i>
        </button>
      ))}
      {!data.items.length && <p className="ad-muted">Akkauntda post topilmadi</p>}
    </div>
  )
}

function TextBox({ label, value, onChange, max = IG_TEXT_MAX, rows = 3, right }) {
  return (
    <label className="ad-field ig-textbox">
      <span className="ig-label">{label}{right}</span>
      <div className="ig-ta">
        <textarea className="ad-input ad-textarea" rows={rows} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
        <small>{value.length} / {max}</small>
      </div>
    </label>
  )
}

function ButtonBox({ value, onChange, url, onUrl }) {
  return (
    <div className="ig-btnrow">
      <input className="ad-input" value={value} maxLength={IG_BUTTON_MAX} onChange={(e) => onChange(e.target.value)} placeholder="Tugma nomi" aria-label="Tugma nomi" />
      {onUrl && <input className="ad-input" value={url} maxLength={1000} onChange={(e) => onUrl(e.target.value)} placeholder="https://qalamai.uz/" aria-label="Havola" inputMode="url" />}
    </div>
  )
}

function StepMessages({ f, setStepMsg }) {
  const { greeting, notFollowing, final } = f.steps
  const fileRef = useRef(null)
  const [up, setUp] = useState('')
  const upload = (file) => {
    if (!file) return
    setUp('…')
    const r = new FileReader()
    r.onload = async () => {
      try {
        const { url } = await admin.igUploadImage(r.result)
        setStepMsg('final', { image: url })
        setUp('')
      } catch (e) {
        setUp(e.message)
      }
    }
    r.readAsDataURL(file)
  }
  return (
    <>
      <h2>Xabar sozlamalari</h2>
      <TextBox label="Salomlaşuv xabari" value={greeting.text} onChange={(text) => setStepMsg('greeting', { text })} />
      <ButtonBox value={greeting.button} onChange={(button) => setStepMsg('greeting', { button })} />
      <small className="ad-hint">Izohga Direct'da faqat bitta xabar yuborişga ruxsat bor — tugma bosilgandan keyin suhbat oçiladi va qolgan xabarlar ketadi.</small>

      {f.followCheck && (
        <>
          <TextBox label="Agar obuna bölmasa" value={notFollowing.text} onChange={(text) => setStepMsg('notFollowing', { text })} />
          <ButtonBox value={notFollowing.button} onChange={(button) => setStepMsg('notFollowing', { button })} />
        </>
      )}

      <TextBox
        label={f.followCheck ? 'Obuna bölgandan söng' : 'Havola xabari'}
        value={final.text}
        onChange={(text) => setStepMsg('final', { text })}
        right={
          <button type="button" className="ig-addimg" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={15} /> Tasvir
          </button>
        }
      />
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} />
      {(final.image || up) && (
        <div className="ig-imgrow">
          {final.image && <img src={final.image} alt="" />}
          {up === '…' ? <span className="ad-spin" /> : up ? <span className="ad-error">{up}</span> : null}
          {final.image && <button type="button" className="ad-btn ad-btn-sm" onClick={() => setStepMsg('final', { image: null })}><Trash2 size={14} /> Rasmni olib taşlaş</button>}
        </div>
      )}
      <ButtonBox value={final.button} onChange={(button) => setStepMsg('final', { button })} url={final.url} onUrl={(url) => setStepMsg('final', { url })} />
    </>
  )
}

function StepExtra({ f, set }) {
  const cr = f.commentReplies
  const setReplies = (patch) => set({ commentReplies: { ...cr, ...patch } })
  const rm = f.reminder
  const setRm = (patch) => set({ reminder: { ...rm, ...patch } })
  return (
    <>
      <h2>Qöşimça sozlamalar</h2>
      <label className="ad-field">
        <span className="ig-label">Çat-bot nomi</span>
        <input className="ad-input" value={f.name} maxLength={IG_RULE_NAME_MAX} onChange={(e) => set({ name: e.target.value })} />
      </label>

      <div className="ig-row-toggle flat">
        <div>
          <b>Izohlarga avtomatik javoblar</b>
          <span>Ularni tasodifiy tartibda işlatamiz</span>
        </div>
        <Toggle on={cr.enabled} onChange={(enabled) => setReplies({ enabled })} />
      </div>
      {cr.enabled && (
        <div className="ig-replies">
          {cr.texts.map((t, i) => (
            <div key={i} className="ig-reply">
              <input className="ad-input" value={t} maxLength={IG_REPLY_MAX} onChange={(e) => setReplies({ texts: cr.texts.map((x, j) => (j === i ? e.target.value : x)) })} />
              <button type="button" className="ad-icon ad-icon-line" onClick={() => setReplies({ texts: cr.texts.filter((_, j) => j !== i) })} aria-label="Olib taşlaş"><X size={15} /></button>
            </div>
          ))}
          {cr.texts.length < IG_REPLIES_MAX && (
            <button type="button" className="ad-btn ig-addrow" onClick={() => setReplies({ texts: [...cr.texts, ''] })}>
              <Plus size={15} /> Avtomatik javob qöşing
            </button>
          )}
        </div>
      )}

      <div className="ig-row-toggle flat">
        <div>
          <b>Havolaga ötişni eslatib qöying</b>
          <span>Tugma bosilmasa, bir marta eslatma yuboramiz</span>
        </div>
        <Toggle on={rm.enabled} onChange={(enabled) => setRm({ enabled })} />
      </div>
      {rm.enabled && (
        <>
          <label className="ad-field">
            <span className="ig-label">Qança vaqtdan keyin</span>
            <select className="ad-input ig-select" value={rm.minutes} onChange={(e) => setRm({ minutes: Number(e.target.value) })}>
              {IG_REMIND_MINUTES.map((m) => <option key={m} value={m}>{m < 60 ? `${m} daqiqa` : `${m / 60} soat`}</option>)}
            </select>
          </label>
          <TextBox label="Eslatma matni" value={rm.text} onChange={(text) => setRm({ text })} rows={2} />
        </>
      )}
    </>
  )
}

/* ───────── phone preview ───────── */

function Bubble({ me, children, button, link }) {
  return (
    <div className={`ig-bub ${me ? 'me' : 'them'}`}>
      <div className="ig-bub-body">
        <p>{children}</p>
        {button && <div className={`ig-bub-btn ${link ? 'link' : ''}`}>{link && <Link2 size={12} />} {button}</div>}
      </div>
    </div>
  )
}

function Phone({ f, acc, view }) {
  const user = acc?.username ?? 'akkaunt'
  const word = f.match === 'any' ? 'Zör!' : f.keywords[0] ?? 'qalamai'
  const replies = f.commentReplies.enabled ? f.commentReplies.texts.filter((t) => t.trim()) : []
  const { greeting, notFollowing, final } = f.steps
  let host = ''
  try {
    host = new URL(final.url).host
  } catch {}
  return (
    <div className="ig-phone">
      <div className="ig-phone-screen">
        {view === 'comment' && (
          <>
            <div className="ig-ph-top"><ChevronLeft size={16} /><div><small>{user.toUpperCase()}</small><b>Naşrlar</b></div></div>
            <div className="ig-ph-post"><IgAvatar src={acc?.pictureUrl} name={user} size={22} /> <b>{user}</b></div>
            <div className="ig-ph-img" />
            <div className="ig-ph-sheet">
              <div className="ig-ph-grab" />
              <b className="ig-ph-title">Izohlar</b>
              {[0, 1].map((i) => (
                <div key={i}>
                  <div className="ig-cmt"><span className="ig-cmt-av" /><div><b>Ism</b> <small>Endi</small><p>{word}</p><small>Javob beriş</small></div></div>
                  {replies.length > 0 && (
                    <div className="ig-cmt reply"><IgAvatar src={acc?.pictureUrl} name={user} size={22} /><div><b>{user}</b> <small>Endi</small><p>{replies[i % replies.length]}</p><small>Javob beriş</small></div></div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {view === 'dm' && (
          <>
            <div className="ig-ph-chat-top"><ChevronLeft size={16} /><IgAvatar src={acc?.pictureUrl} name={user} size={26} /><b>{user}</b></div>
            <div className="ig-ph-chat">
              {f.triggers.comment && <div className="ig-ph-ctx">Izohingizga javob: «{word}»</div>}
              {!f.triggers.comment && <Bubble me>{word}</Bubble>}
              <Bubble button={greeting.button}>{greeting.text}</Bubble>
              <Bubble me>{greeting.button}</Bubble>
              {f.followCheck && (
                <>
                  <Bubble button={notFollowing.button}>{notFollowing.text}</Bubble>
                  <Bubble me>{notFollowing.button}</Bubble>
                </>
              )}
              {final.image && <div className="ig-bub them"><img className="ig-bub-img" src={final.image} alt="" /></div>}
              <Bubble button={final.button} link>{final.text}</Bubble>
            </div>
          </>
        )}
        {view === 'link' && (
          <>
            <div className="ig-ph-chat-top"><ChevronLeft size={16} /><IgAvatar src={acc?.pictureUrl} name={user} size={26} /><b>{user}</b></div>
            <div className="ig-ph-chat">
              <Bubble button={final.button} link>{final.text}</Bubble>
              {f.reminder.enabled && (
                <>
                  <div className="ig-ph-ctx">{f.reminder.minutes < 60 ? `${f.reminder.minutes} daqiqadan keyin` : `${f.reminder.minutes / 60} soatdan keyin`}, agar bosilmasa</div>
                  <Bubble button={final.button} link>{f.reminder.text}</Bubble>
                </>
              )}
              <div className="ig-ph-site">
                <ExternalLink size={14} />
                <div><b>{host || 'havola'}</b><small>Tugma bosilganda şu sahifa oçiladi, bosiş hisoblanadi</small></div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
