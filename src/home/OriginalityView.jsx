// «Originallik» — QalamAI Originality Suite: Plagiat tekşiruvi, AI detektor, Qalam Humanizer,
// Hisobotlarim and Foydalanish tarixi. Documents are read in the browser; only their text goes to
// the server, which runs the check in the background while this page shows its progress.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ShieldCheck, FileMagnifyingGlass, Robot, PenNib, Files, ClockCounterClockwise, UploadSimple, X, ArrowLeft, DownloadSimple,
  Trash, Copy, Check, Warning, Info, LinkSimple, Lock, Sparkle, CircleNotch, ArrowSquareOut, Coins as CoinsIcon,
} from '@phosphor-icons/react'
import { ApiError } from '../api.js'
import { useWallet } from '../coins.js'
import { DocError, MAX_MB, readDocument } from './docSource.js'
import {
  ACCEPT, KINDS, OUT_LANGS, STYLES, countWords, deleteAllReports, deleteReport, downloadPdf, downloadText, getReport, getStatus, getUsage,
  listReports, priceFor, refreshCoins, startRun,
} from '../originality.js'
import { formatNumber, getLang, t } from '../i18n/index.js'
import './projects.css'
import './templates.css'
import './originality.css'

export const OR_TAB_KEY = 'qalamai.or.tab'
const TABS = [
  ['plagiarism', FileMagnifyingGlass],
  ['ai', Robot],
  ['humanize', PenNib],
  ['reports', Files],
  ['history', ClockCounterClockwise],
]
const KIND_ICON = { plagiarism: FileMagnifyingGlass, ai: Robot, humanize: PenNib }
const fmt = (n) => formatNumber(n)
const pad = (n) => String(n).padStart(2, '0')
/** 03.12.2026 19:44 — the same in every language (Intl gives odd forms for Uzbek). */
const when = (d, time = true) => {
  const x = new Date(d)
  return `${pad(x.getDate())}.${pad(x.getMonth() + 1)}.${x.getFullYear()}${time ? ` ${pad(x.getHours())}:${pad(x.getMinutes())}` : ''}`
}

/** A server error → the text to show. */
const errText = (err) => (err instanceof ApiError ? err.message : err instanceof DocError ? t(`fs.err.${err.code}`, { mb: MAX_MB }) : t('or.err.generic'))

export default function OriginalityView({ notify }) {
  const [tab, setTab] = useState(() => {
    const saved = sessionStorage.getItem(OR_TAB_KEY)
    return TABS.some(([id]) => id === saved) ? saved : 'plagiarism'
  })
  const [openId, setOpenId] = useState(null)
  const [status, setStatus] = useState(null)
  const [statusErr, setStatusErr] = useState(null)

  const loadStatus = useCallback(() => {
    getStatus().then(setStatus, (e) => setStatusErr(errText(e)))
  }, [])
  useEffect(loadStatus, [loadStatus])
  useEffect(() => {
    sessionStorage.setItem(OR_TAB_KEY, tab)
  }, [tab])
  // other screens (the Plagiat / Qayta yoziş apps) open a tool here
  useEffect(() => {
    const on = (e) => {
      setTab(e.detail)
      setOpenId(null)
    }
    window.addEventListener('qalam:or-tab', on)
    return () => window.removeEventListener('qalam:or-tab', on)
  }, [])

  const go = (id) => {
    setTab(id)
    setOpenId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="or">
      <header className="or-head">
        <div className="tv-bg" aria-hidden="true">
          <span className="pj-wash" />
          <span className="pj-paper" />
        </div>
        <div className="or-head-text">
          <span className="pj-greet">
            <ShieldCheck size={14} weight="duotone" className="or-ic" />
            {t('or.eyebrow')}
          </span>
          <h1 className="pj-title">
            {t('or.title1')} <em>{t('or.title2')}</em>
          </h1>
          <p className="pj-sub or-sub">{t('or.sub')}</p>
          <div className="pj-tabs or-tabs" role="tablist">
            {TABS.map(([id, Icon]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => go(id)}>
                <Icon size={15} weight={tab === id ? 'duotone' : 'regular'} /> {t(`or.tab.${id}`)}
              </button>
            ))}
          </div>
        </div>
        <HeadArt />
      </header>

      {statusErr && !status && <ErrorBox text={statusErr} onRetry={() => { setStatusErr(null); loadStatus() }} />}

      {openId ? (
        <ReportPage key={openId} id={openId} onBack={() => setOpenId(null)} onDeleted={() => { setOpenId(null); notify?.(t('or.deleted')) }} notify={notify} onFinished={loadStatus} />
      ) : KINDS.includes(tab) ? (
        status ? <Composer key={tab} kind={tab} status={status} onStarted={(rep) => setOpenId(rep.id)} /> : !statusErr && <div className="or-skel" aria-busy="true" />
      ) : tab === 'reports' ? (
        <ReportList onOpen={setOpenId} notify={notify} />
      ) : (
        <History onOpen={setOpenId} />
      )}
    </div>
  )
}

/* ───────── header art ───────── */

function HeadArt() {
  return (
    <div className="or-art" aria-hidden="true">
      <div className="or-art-doc">
        <i style={{ '--w': '86%' }} />
        <i className="hit" style={{ '--w': '70%' }} />
        <i style={{ '--w': '92%' }} />
        <i className="part" style={{ '--w': '58%' }} />
        <i style={{ '--w': '80%' }} />
        <i style={{ '--w': '66%' }} />
      </div>
      <div className="or-art-badge">
        <Donut value={82} size={64} stroke={7} tone="good" />
        <span>{t('or.original')}</span>
      </div>
    </div>
  )
}

/* ───────── shared bits ───────── */

function Donut({ value, size = 132, stroke = 12, tone = 'bad', label }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <div className={`or-donut tone-${tone}`} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="bg" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="fg" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      {label !== undefined && (
        <div className="or-donut-text">
          <b>{label}</b>
        </div>
      )}
    </div>
  )
}

function ErrorBox({ text, onRetry }) {
  return (
    <div className="or-alert bad" role="alert">
      <Warning size={18} weight="duotone" />
      <span>{text}</span>
      {onRetry && (
        <button className="or-link" onClick={onRetry}>
          {t('or.retry')}
        </button>
      )}
    </div>
  )
}

const toneOf = (kind, score) =>
  kind === 'plagiarism' ? (score >= 30 ? 'bad' : score >= 15 ? 'mid' : 'good') : kind === 'ai' ? (score >= 70 ? 'bad' : score > 30 ? 'mid' : 'good') : 'good'

/* ───────── the form of a tool ───────── */

function Composer({ kind, status, onStarted }) {
  const tool = status.tools[kind]
  const wallet = useWallet()
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [fileName, setFileName] = useState('')
  const [reading, setReading] = useState(false)
  const [drag, setDrag] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [style, setStyle] = useState('natural')
  const [outLang, setOutLang] = useState(() => (OUT_LANGS.includes(getLang()) ? getLang() : getLang().startsWith('uz') ? 'uz' : 'en'))
  const input = useRef(null)

  const words = useMemo(() => countWords(text), [text])
  const free = tool.freeLeft > 0
  const price = free ? 0 : priceFor(tool, Math.max(words, 1))
  const tooShort = words > 0 && words < tool.minWords
  const tooLong = words > tool.maxWords
  const off = !tool.enabled || !tool.ready

  async function takeFile(file) {
    if (!file) return
    setErr('')
    const ext = file.name.split('.').pop().toLowerCase()
    if (!ACCEPT.split(',').includes(`.${ext}`)) return setErr(t('or.err.fileType'))
    setReading(true)
    try {
      const doc = await readDocument(file)
      setText(doc.blocks.map((b) => b.text).join('\n\n'))
      setTitle(doc.title || doc.name)
      setFileName(file.name)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setReading(false)
    }
  }

  async function submit() {
    if (busy || off || !words || tooShort || tooLong) return
    setBusy(true)
    setErr('')
    try {
      const options = { source: fileName ? 'file' : 'paste', ...(kind === 'humanize' ? { style, lang: outLang } : {}) }
      const rep = await startRun({ kind, text, title: title || text.split(/\s+/).slice(0, 8).join(' '), options })
      if (rep) onStarted(rep)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const clear = () => {
    setText('')
    setTitle('')
    setFileName('')
    setErr('')
  }

  return (
    <div className="or-grid">
      <section className="or-card or-compose">
        <div className="or-card-head">
          <h2>{t(`or.${kind}.title`)}</h2>
          <p>{t(`or.${kind}.lead`)}</p>
        </div>

        {off && (
          <div className="or-alert warn">
            <Info size={18} weight="duotone" />
            <span>{!tool.enabled ? t('or.off.disabled') : kind === 'plagiarism' ? t('or.off.search') : t('or.off.ai')}</span>
          </div>
        )}

        {!text ? (
          <div
            className={`or-drop ${drag ? 'drag' : ''} ${reading ? 'reading' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              takeFile(e.dataTransfer.files?.[0])
            }}
          >
            <div className="or-drop-ic">{reading ? <CircleNotch size={26} className="spin" /> : <UploadSimple size={26} weight="duotone" />}</div>
            <b>{reading ? t('or.reading') : t('or.drop')}</b>
            <span>{t('or.dropHint', { mb: MAX_MB })}</span>
            <div className="or-drop-actions">
              <button className="or-btn ghost" onClick={() => input.current?.click()} disabled={reading}>
                {t('or.pickFile')}
              </button>
              <span className="or-or">{t('or.or')}</span>
              <button className="or-btn ghost" onClick={() => setText(' ')} disabled={reading}>
                {t('or.pasteText')}
              </button>
            </div>
            <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { takeFile(e.target.files?.[0]); e.target.value = '' }} />
            <p className="or-privacy">
              <Lock size={13} weight="duotone" /> {t('or.privacyFile')}
            </p>
          </div>
        ) : (
          <div className="or-editor">
            {fileName && (
              <div className="or-file">
                <Files size={16} weight="duotone" />
                <span>{fileName}</span>
              </div>
            )}
            <textarea
              autoFocus={!fileName}
              value={text.trimStart() === '' ? '' : text}
              onChange={(e) => setText(e.target.value || ' ')}
              placeholder={t('or.placeholder')}
              aria-label={t('or.placeholder')}
            />
            <div className="or-editor-foot">
              <span className={tooLong || tooShort ? 'bad' : ''}>
                {t('or.words', { n: fmt(words) })}
                {tooShort && ` · ${t('or.minWords', { n: tool.minWords })}`}
                {tooLong && ` · ${t('or.maxWords', { n: fmt(tool.maxWords) })}`}
              </span>
              <button className="or-link" onClick={clear}>
                <X size={13} /> {t('or.clear')}
              </button>
            </div>
          </div>
        )}

        {kind === 'humanize' && (
          <div className="or-options">
            <div className="or-field">
              <label>{t('or.style')}</label>
              <div className="or-chips" role="radiogroup">
                {STYLES.map((s) => (
                  <button key={s} role="radio" aria-checked={style === s} className={style === s ? 'on' : ''} onClick={() => setStyle(s)} title={t(`or.style.${s}.hint`)}>
                    {t(`or.style.${s}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="or-field">
              <label>{t('or.outLang')}</label>
              <div className="or-chips" role="radiogroup">
                {OUT_LANGS.map((l) => (
                  <button key={l} role="radio" aria-checked={outLang === l} className={outLang === l ? 'on' : ''} onClick={() => setOutLang(l)}>
                    {t(`or.lang.${l}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {err && <ErrorBox text={err} />}

        <div className="or-submit">
          <div className="or-price">
            {free ? (
              <span className="or-free">
                <Sparkle size={14} weight="fill" /> {t('or.freeLeft', { n: tool.freeLeft })}
              </span>
            ) : (
              <span>
                <CoinsIcon size={15} weight="duotone" /> {words ? t('or.price', { n: price }) : t('or.pricePer', { n: tool.per1000, min: tool.min })}
              </span>
            )}
            {!free && wallet.ready && words > 0 && price > wallet.coins && <span className="bad">{t('or.notEnough', { n: wallet.coins })}</span>}
          </div>
          <button className="or-btn primary" onClick={submit} disabled={busy || off || !words || tooShort || tooLong}>
            {busy ? <CircleNotch size={16} className="spin" /> : KIND_ICON[kind] && <IconOf kind={kind} />}
            {t(`or.${kind}.go`)}
          </button>
        </div>
      </section>

      <aside className="or-side">
        <div className="or-card or-how">
          <h3>{t('or.how')}</h3>
          <ol>
            {t(`or.${kind}.steps`)
              .split('|')
              .map((s, i) => (
                <li key={i}>
                  <span>{i + 1}</span>
                  {s}
                </li>
              ))}
          </ol>
        </div>
        <div className={`or-card or-note ${kind === 'ai' ? 'warn' : ''}`}>
          <Info size={18} weight="duotone" />
          <p>{t(`or.${kind}.note`)}</p>
        </div>
        <div className="or-card or-note">
          <Lock size={18} weight="duotone" />
          <p>{t('or.privacy', { days: status.retentionDays })}</p>
        </div>
      </aside>
    </div>
  )
}

function IconOf({ kind, size = 16 }) {
  const Icon = KIND_ICON[kind]
  return <Icon size={size} weight="duotone" />
}

/* ───────── a report (progress while it runs) ───────── */

function ReportPage({ id, onBack, onDeleted, notify, onFinished }) {
  const [rep, setRep] = useState(null)
  const [err, setErr] = useState('')
  const wasRunning = useRef(false)

  useEffect(() => {
    let stop = false
    let timer
    const ctl = new AbortController()
    const tick = async () => {
      try {
        const r = await getReport(id, { signal: ctl.signal })
        if (stop) return
        setRep(r)
        if (r.status === 'queued' || r.status === 'running') {
          wasRunning.current = true
          timer = setTimeout(tick, 1200)
        } else if (wasRunning.current) {
          if (r.refunded) refreshCoins()
          onFinished?.()
        }
      } catch (e) {
        if (stop || e.name === 'AbortError') return
        setErr(errText(e))
      }
    }
    tick()
    return () => {
      stop = true
      clearTimeout(timer)
      ctl.abort()
    }
  }, [id, onFinished])

  async function remove() {
    if (!window.confirm(t('or.confirmDelete'))) return
    try {
      await deleteReport(id)
      onDeleted()
    } catch (e) {
      notify?.(errText(e))
    }
  }

  return (
    <div className="or-report">
      <div className="or-report-bar">
        <button className="or-btn ghost" onClick={onBack}>
          <ArrowLeft size={16} /> {t('or.back')}
        </button>
        {rep && (
          <div className="or-report-title">
            <IconOf kind={rep.kind} />
            <div>
              <b>{rep.title || t(`or.tab.${rep.kind}`)}</b>
              <span>
                {t(`or.tab.${rep.kind}`)} · {t('or.words', { n: fmt(rep.words) })} · {when(rep.createdAt)}
              </span>
            </div>
          </div>
        )}
        {rep && rep.status === 'done' && <ReportActions rep={rep} notify={notify} onDelete={remove} />}
      </div>

      {err && <ErrorBox text={err} />}
      {!rep && !err && <div className="or-skel" aria-busy="true" />}
      {rep && (rep.status === 'queued' || rep.status === 'running') && <Progress rep={rep} />}
      {rep?.status === 'failed' && <Failed rep={rep} onBack={onBack} />}
      {rep?.status === 'done' && rep.result && (rep.kind === 'plagiarism' ? <PlagiarismReport rep={rep} /> : rep.kind === 'ai' ? <AiReport rep={rep} /> : <HumanizeReport rep={rep} notify={notify} />)}
    </div>
  )
}

function ReportActions({ rep, notify, onDelete }) {
  const [busy, setBusy] = useState(false)
  const { premium } = useWallet()
  return (
    <div className="or-report-actions">
      <button
        className="or-btn dark"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            if (await downloadPdf(rep)) notify?.(t('or.pdfDone'))
          } catch (e) {
            notify?.(errText(e))
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <CircleNotch size={16} className="spin" /> : <DownloadSimple size={16} />}
        {t('or.pdf')}
        {!premium && <span className="or-pro">PRO</span>}
      </button>
      <button className="or-icon-btn" onClick={onDelete} aria-label={t('or.delete')} title={t('or.delete')}>
        <Trash size={17} />
      </button>
    </div>
  )
}

const STAGES = { plagiarism: ['queued', 'search', 'read', 'compare'], ai: ['queued', 'analyze', 'compare'], humanize: ['queued', 'rewrite'] }

function Progress({ rep }) {
  const stages = STAGES[rep.kind]
  const at = Math.max(0, stages.indexOf(rep.stage === 'start' ? stages[1] : rep.stage))
  return (
    <div className="or-card or-progress" role="status" aria-live="polite">
      <div className="or-progress-top">
        <div className="or-scan">
          <IconOf kind={rep.kind} size={26} />
        </div>
        <div>
          <b>{t(`or.stage.${stages[at] ?? 'queued'}`)}</b>
          <span>{t('or.stageHint')}</span>
        </div>
        <strong>{rep.progress}%</strong>
      </div>
      <div className="or-bar">
        <i style={{ width: `${Math.max(3, rep.progress)}%` }} />
      </div>
      <ol className="or-steps">
        {stages.map((s, i) => (
          <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''}>
            {i < at ? <Check size={13} weight="bold" /> : <span>{i + 1}</span>}
            {t(`or.stage.${s}`)}
          </li>
        ))}
      </ol>
    </div>
  )
}

function Failed({ rep, onBack }) {
  const key = `or.fail.${rep.errorCode}`
  const known = ['SEARCH_KEY', 'SEARCH_QUOTA', 'SEARCH_FAILED', 'AI_REFUSED', 'AI_BAD_ANSWER', 'INTERRUPTED'].includes(rep.errorCode)
  return (
    <div className="or-card or-failed">
      <Warning size={34} weight="duotone" />
      <h3>{t('or.failed')}</h3>
      <p>{known ? t(key) : t('or.fail.FAILED')}</p>
      {rep.refunded && (
        <p className="or-refund">
          <CoinsIcon size={15} weight="duotone" /> {t('or.refunded', { n: rep.cost || 0 })}
        </p>
      )}
      <button className="or-btn primary" onClick={onBack}>
        {t('or.tryAgain')}
      </button>
    </div>
  )
}

/* ───────── plagiarism report ───────── */

function PlagiarismReport({ rep }) {
  const r = rep.result
  const [active, setActive] = useState(null)
  const sourcesRef = useRef(null)
  const paragraphs = useMemo(() => {
    const out = []
    for (const s of r.sentences) {
      if (!out[s.p]) out[s.p] = []
      out[s.p].push(s)
    }
    return out.filter(Boolean)
  }, [r.sentences])
  const copied = r.sentences.filter((s) => s.m === 'match').reduce((a, s) => a + s.w, 0)
  const partial = r.sentences.filter((s) => s.m === 'partial').reduce((a, s) => a + s.w, 0)

  const pick = (k) => {
    setActive((cur) => (cur === k ? null : k))
    sourcesRef.current?.querySelector(`[data-k="${k}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <div className="or-result">
      <section className="or-card or-summary">
        <div className="or-score">
          <Donut value={r.similarity} tone={toneOf('plagiarism', r.similarity)} label={`${r.similarity}%`} />
          <div>
            <span className="or-k">{t('or.similarity')}</span>
            <b className={`or-verdict tone-${toneOf('plagiarism', r.similarity)}`}>{t(`or.plag.band.${toneOf('plagiarism', r.similarity)}`)}</b>
          </div>
        </div>
        <div className="or-stats">
          <Stat k={t('or.original')} v={`${Math.round((100 - r.similarity) * 10) / 10}%`} tone="good" />
          <Stat k={t('or.copiedWords')} v={fmt(copied)} tone="bad" />
          <Stat k={t('or.partialWords')} v={fmt(partial)} tone="mid" />
          <Stat k={t('or.sourcesN')} v={fmt(r.sources.length)} />
        </div>
        <p className="or-meta">
          {t('or.searched', { n: r.searched, p: r.pagesRead, f: r.found })}
          {r.searchFailed > 0 && ` · ${t('or.searchFailed', { n: r.searchFailed })}`}
          {r.excludedWords > 0 && ` · ${t('or.excluded', { n: fmt(r.excludedWords) })}`}
        </p>
      </section>

      <div className="or-two">
        <section className="or-card or-text">
          <div className="or-text-head">
            <h3>{t('or.highlighted')}</h3>
            <div className="or-legend">
              <span className="m-match">{t('or.legend.match')}</span>
              <span className="m-partial">{t('or.legend.partial')}</span>
              <span className="m-skip">{t('or.legend.skip')}</span>
            </div>
          </div>
          <div className="or-doc">
            {paragraphs.map((sents, i) => (
              <p key={i}>
                {sents.map((s, j) => {
                  const cls = s.m ? `m-${s.m}` : s.biblio || s.quoted ? 'm-skip' : ''
                  return (
                    <span key={j}>
                      {s.m ? (
                        <mark className={`${cls} ${active === s.s ? 'hot' : ''}`} onClick={() => pick(s.s)} title={t('or.matchTip', { pct: Math.round(s.r * 100), n: s.s + 1 })}>
                          {s.t}
                          <sup>{s.s + 1}</sup>
                        </mark>
                      ) : (
                        <span className={cls}>{s.t}</span>
                      )}{' '}
                    </span>
                  )
                })}
              </p>
            ))}
          </div>
        </section>

        <section className="or-card or-sources" ref={sourcesRef}>
          <h3>{t('or.sources')}</h3>
          {!r.sources.length ? (
            <div className="or-empty small">
              <ShieldCheck size={30} weight="duotone" />
              <p>{t('or.noSources')}</p>
            </div>
          ) : (
            <ol>
              {r.sources.map((s, k) => (
                <li key={s.url} data-k={k} className={active === k ? 'on' : ''} onMouseEnter={() => setActive(k)} onMouseLeave={() => setActive(null)}>
                  <span className="or-src-n">{k + 1}</span>
                  <div className="or-src-body">
                    <b>{s.title || hostOf(s.url)}</b>
                    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">
                      <LinkSimple size={12} /> {hostOf(s.url)} <ArrowSquareOut size={11} />
                    </a>
                    <div className="or-src-bar">
                      <i style={{ width: `${Math.min(100, s.pct)}%` }} />
                    </div>
                    {s.via === 'snippet' && <small>{t('or.viaSnippet')}</small>}
                  </div>
                  <strong>{s.pct}%</strong>
                </li>
              ))}
            </ol>
          )}
          <p className="or-fineprint">{t('or.plagiarism.note')}</p>
        </section>
      </div>
    </div>
  )
}

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function Stat({ k, v, tone }) {
  return (
    <div className={`or-stat ${tone ? `tone-${tone}` : ''}`}>
      <span>{k}</span>
      <b>{v}</b>
    </div>
  )
}

/* ───────── AI estimate report ───────── */

function AiReport({ rep }) {
  const r = rep.result
  const tone = toneOf('ai', r.ai)
  const meters = [
    ['burst', r.stats.burstiness, Math.min(1, r.stats.burstiness / 0.8)],
    ['lexical', r.stats.lexical, r.stats.lexical],
    ['repeats', r.stats.repeats, Math.min(1, r.stats.repeats / 0.2)],
  ]
  return (
    <div className="or-result">
      <div className="or-alert warn big">
        <Warning size={20} weight="duotone" />
        <span>{t('or.ai.disclaimer')}</span>
      </div>
      <section className="or-card or-summary">
        <div className="or-score">
          <Donut value={r.ai} tone={tone} label={`${r.ai}%`} />
          <div>
            <span className="or-k">{t('or.aiProb')}</span>
            <b className={`or-verdict tone-${tone}`}>{t(`or.ai.band.${r.band}`)}</b>
            <span className={`or-conf c-${r.confidence}`}>{t(`or.conf.${r.confidence}`)}</span>
          </div>
        </div>
        <div className="or-split" aria-label={t('or.aiProb')}>
          <div className="or-split-bar">
            <i className="ai" style={{ width: `${r.ai}%` }} />
            <i className="human" style={{ width: `${r.human}%` }} />
          </div>
          <div className="or-split-legend">
            <span className="ai">{t('or.aiShort', { n: r.ai })}</span>
            <span className="human">{t('or.humanShort', { n: r.human })}</span>
          </div>
        </div>
      </section>

      <div className="or-two">
        <section className="or-card or-text">
          <h3>{t('or.byParagraph')}</h3>
          <div className="or-paras">
            {r.paragraphs.map((p, i) => {
              const pt = p.ai == null ? 'none' : toneOf('ai', p.ai)
              return (
                <div key={i} className={`or-para tone-${pt}`}>
                  <div className="or-para-head">
                    <span className="or-para-score">{p.ai == null ? '—' : `AI ${p.ai}%`}</span>
                    {p.why && <span className="or-para-why">{p.why}</span>}
                  </div>
                  <p>{p.t}</p>
                </div>
              )
            })}
          </div>
        </section>
        <section className="or-card or-explain">
          <h3>{t('or.explanation')}</h3>
          {r.summary && <p className="or-summary-text">{r.summary}</p>}
          {r.signals?.length > 0 && (
            <ul className="or-signals">
              {r.signals.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
          <h4>{t('or.stats')}</h4>
          <div className="or-meters">
            <div className="or-meter">
              <span>{t('or.stat.avg')}</span>
              <b>{t('or.wordsShort', { n: r.stats.avgSentence })}</b>
            </div>
            {meters.map(([k, v, fill]) => (
              <div className="or-meter" key={k}>
                <span>
                  {t(`or.stat.${k}`)} <b>{v}</b>
                </span>
                <div className="or-meter-bar">
                  <i style={{ width: `${Math.round(fill * 100)}%` }} />
                </div>
                <small>{t(`or.stat.${k}.hint`)}</small>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

/* ───────── Humanizer result ───────── */

function HumanizeReport({ rep, notify }) {
  const r = rep.result
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(r.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      notify?.(t('or.err.generic'))
    }
  }
  return (
    <div className="or-result">
      {r.lost?.length > 0 && (
        <div className="or-alert warn">
          <Warning size={18} weight="duotone" />
          <span>
            {t('or.lost')} <b>{r.lost.join(' · ')}</b>
          </span>
        </div>
      )}
      <div className="or-two even">
        <section className="or-card or-text">
          <h3>{t('or.before')}</h3>
          <div className="or-plain muted">{rep.input}</div>
        </section>
        <section className="or-card or-text after">
          <div className="or-text-head">
            <h3>
              {t('or.after')} <span className="or-tag">{t(`or.style.${r.style}`)}</span>
            </h3>
            <div className="or-text-tools">
              <button className="or-btn ghost sm" onClick={copy}>
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t('or.copied') : t('or.copy')}
              </button>
              <button className="or-btn ghost sm" onClick={() => downloadText(r.text, `qalamai-humanizer-${rep.id.slice(4, 12)}.txt`)}>
                <DownloadSimple size={14} /> TXT
              </button>
            </div>
          </div>
          <div className="or-plain">{r.text}</div>
          <p className="or-fineprint">{t('or.humanize.note')}</p>
        </section>
      </div>
    </div>
  )
}

/* ───────── Hisobotlarim ───────── */

function ReportList({ onOpen, notify }) {
  const [kind, setKind] = useState('')
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const load = useCallback(() => {
    setErr('')
    listReports({ kind, limit: 100 }).then(setRows, (e) => setErr(errText(e)))
  }, [kind])
  useEffect(load, [load])
  // runs still going: refresh the list now and then
  useEffect(() => {
    if (!rows?.some((r) => r.status === 'queued' || r.status === 'running')) return
    const id = setTimeout(load, 2500)
    return () => clearTimeout(id)
  }, [rows, load])

  async function removeAll() {
    if (!window.confirm(t('or.confirmDeleteAll'))) return
    try {
      await deleteAllReports()
      notify?.(t('or.deletedAll'))
      load()
    } catch (e) {
      notify?.(errText(e))
    }
  }

  return (
    <section className="or-card or-list">
      <div className="or-list-head">
        <div className="or-chips">
          {['', ...KINDS].map((k) => (
            <button key={k || 'all'} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k ? t(`or.tab.${k}`) : t('or.all')}
            </button>
          ))}
        </div>
        {rows?.length > 0 && (
          <button className="or-link danger" onClick={removeAll}>
            <Trash size={14} /> {t('or.deleteAll')}
          </button>
        )}
      </div>
      {err && <ErrorBox text={err} onRetry={load} />}
      {!rows && !err && <div className="or-skel" aria-busy="true" />}
      {rows?.length === 0 && (
        <div className="or-empty">
          <Files size={40} weight="duotone" />
          <b>{t('or.emptyTitle')}</b>
          <p>{t('or.emptyText')}</p>
        </div>
      )}
      {rows?.length > 0 && (
        <ul className="or-rows">
          {rows.map((r) => (
            <li key={r.id}>
              <button className="or-row" onClick={() => onOpen(r.id)}>
                <span className={`or-row-ic k-${r.kind}`}>
                  <IconOf kind={r.kind} size={18} />
                </span>
                <span className="or-row-main">
                  <b>{r.title || t(`or.tab.${r.kind}`)}</b>
                  <span>
                    {t(`or.tab.${r.kind}`)} · {t('or.words', { n: fmt(r.words) })} · {when(r.createdAt)}
                  </span>
                </span>
                <RowStatus r={r} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function RowStatus({ r }) {
  if (r.status === 'queued' || r.status === 'running')
    return (
      <span className="or-pill run">
        <CircleNotch size={12} className="spin" /> {r.progress}%
      </span>
    )
  if (r.status === 'failed') return <span className="or-pill bad">{t('or.failedShort')}</span>
  if (r.score == null) return <span className="or-pill good">{t('or.ready')}</span>
  const tone = toneOf(r.kind, r.score)
  return <span className={`or-pill tone-${tone}`}>{r.kind === 'ai' ? `AI ${r.score}%` : `${r.score}%`}</span>
}

/* ───────── Foydalanish tarixi ───────── */

function History({ onOpen }) {
  const [usage, setUsage] = useState(null)
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const load = useCallback(() => {
    setErr('')
    Promise.all([getUsage(), listReports({ limit: 100 })]).then(([u, r]) => {
      setUsage(u)
      setRows(r)
    }, (e) => setErr(errText(e)))
  }, [])
  useEffect(load, [load])
  const by = Object.fromEntries((usage ?? []).map((u) => [u.kind, u]))
  const total = (usage ?? []).reduce((a, u) => a + u.coins, 0)

  return (
    <div className="or-history">
      {err && <ErrorBox text={err} onRetry={load} />}
      <div className="or-usage">
        {KINDS.map((k) => (
          <div className="or-card or-usage-card" key={k}>
            <span className={`or-row-ic k-${k}`}>
              <IconOf kind={k} size={18} />
            </span>
            <span className="or-k">{t(`or.tab.${k}`)}</span>
            <b>{fmt(by[k]?.runs ?? 0)}</b>
            <small>
              {t('or.thisMonth', { n: by[k]?.month ?? 0 })} · {t('or.coinsSpent', { n: fmt(by[k]?.coins ?? 0) })}
            </small>
          </div>
        ))}
        <div className="or-card or-usage-card total">
          <span className="or-row-ic">
            <CoinsIcon size={18} weight="duotone" />
          </span>
          <span className="or-k">{t('or.totalCoins')}</span>
          <b>{fmt(total)}</b>
          <small>{t('or.onlyFinished')}</small>
        </div>
      </div>
      <section className="or-card or-list">
        <h3>{t('or.allRuns')}</h3>
        {!rows && !err && <div className="or-skel" aria-busy="true" />}
        {rows?.length === 0 && (
          <div className="or-empty small">
            <ClockCounterClockwise size={32} weight="duotone" />
            <p>{t('or.emptyText')}</p>
          </div>
        )}
        {rows?.length > 0 && (
          <div className="or-table-wrap">
            <table className="or-table">
              <thead>
                <tr>
                  <th>{t('or.col.date')}</th>
                  <th>{t('or.col.tool')}</th>
                  <th>{t('or.col.doc')}</th>
                  <th>{t('or.col.words')}</th>
                  <th>{t('or.col.result')}</th>
                  <th>{t('or.col.coins')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} onClick={() => onOpen(r.id)}>
                    <td>{when(r.createdAt)}</td>
                    <td>{t(`or.tab.${r.kind}`)}</td>
                    <td className="ellipsis">{r.title || '—'}</td>
                    <td>{fmt(r.words)}</td>
                    <td>
                      <RowStatus r={r} />
                    </td>
                    <td>{r.free ? t('or.freeShort') : r.refunded ? t('or.refundedShort') : fmt(r.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
