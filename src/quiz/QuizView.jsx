// «Test yaratiş»: a teacher writes a test with the AI (from a topic or a file), checks it, publishes
// a link, and watches who scored what. The first AI test of an account is free; the rest cost coins
// (shared/quiz.js quizPrice). The key is kept on the server; students open qalamai.uz/t/<code>.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Sparkle, FileArrowUp, TextAlignLeft, Minus, Plus, X, Exam, Users, ChartLineUp, LinkSimple, Timer, GraduationCap, ArrowRight, SealCheck, Lightning, Gift, PencilSimpleLine, ShieldCheck, CheckCircle, ClipboardText,
} from '@phosphor-icons/react'
import { formatNumber, t } from '../i18n/index.js'
import { aiQuiz, openCoinShop, useWallet } from '../coins.js'
import { CoinIcon } from '../components/Coins.jsx'
import { DeckLangPicker, deckLangs, defaultDeckLang } from '../home/DeckLang.jsx'
import { ACCEPT, DocError, MAX_MB, readDocument } from '../home/docSource.js'
import { useNoReload } from '../lib/reloadGuard.js'
import { LETTERS, LETTER_STYLES, QUIZ_COUNT, QUIZ_FREE_MAX, QUIZ_LEVELS, QUIZ_OPTIONS, QUIZ_SOURCE_MAX, QUIZ_STEPS, QUIZ_TIMES, QUIZ_TOPIC_MAX, quizPrice } from '../../shared/quiz.js'
import { createQuiz, myQuizzes } from './api.js'
import QuizDetail from './QuizDetail.jsx'
import { StatusChip, timeText } from './parts.jsx'
import './quiz.css'

const OPEN_KEY = 'qalamai.qz.open'
const EXAMPLES = () => t('qz.examples').split('|')

/** The document's text for the AI: headings marked, paragraphs joined, cut to the limit. */
const docText = (doc) =>
  doc.blocks
    .map((b) => (b.kind === 'h' ? `\n## ${b.text}` : b.text))
    .join('\n')
    .slice(0, QUIZ_SOURCE_MAX)

function Stepper({ value, onChange, min, max }) {
  const set = (v) => onChange(Math.max(min, Math.min(max, v)))
  return (
    <div className="qz-stepper">
      <button type="button" onClick={() => set(value - 5)} disabled={value <= min} aria-label="−">
        <Minus size={15} weight="bold" />
      </button>
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)}
        onBlur={() => set(value || QUIZ_COUNT.default)}
        aria-label={t('qz.count')}
      />
      <button type="button" onClick={() => set(value + 5)} disabled={value >= max} aria-label="+">
        <Plus size={15} weight="bold" />
      </button>
    </div>
  )
}

function Composer({ free, onMade, notify }) {
  const { coins } = useWallet()
  const [mode, setMode] = useState('topic') // topic | file
  const [topic, setTopic] = useState(() => {
    // the topic typed in the Telegram bot («Test yaratiş»), handed over by src/tgapp.js
    const v = sessionStorage.getItem('qalamai.qz.topic') ?? ''
    sessionStorage.removeItem('qalamai.qz.topic')
    return v
  })
  const [doc, setDoc] = useState(null)
  const [reading, setReading] = useState(false)
  const [drag, setDrag] = useState(false)
  const [count, setCount] = useState(QUIZ_COUNT.default)
  const [options, setOptions] = useState(4)
  const [level, setLevel] = useState('mixed')
  const [lang, setLang] = useState(defaultDeckLang)
  const [subject, setSubject] = useState('')
  const [time, setTime] = useState(30)
  const [err, setErr] = useState('')
  const [job, setJob] = useState(null) // { list: [], count, done }
  const abort = useRef(null)
  const fileInput = useRef(null)
  const langs = useMemo(deckLangs, [])
  useNoReload(Boolean(job && !job.done))

  const file = mode === 'file' && doc
  const isFree = free && count <= QUIZ_FREE_MAX
  const price = quizPrice({ count, file: Boolean(file) })
  const ready = mode === 'topic' ? topic.trim().length >= 3 : Boolean(doc)

  async function pick(f) {
    if (!f) return
    setErr('')
    setReading(true)
    try {
      setDoc(await readDocument(f))
    } catch (e) {
      setErr(e instanceof DocError ? t(`fs.err.${e.code}`, { mb: MAX_MB }) : t('fs.err.read'))
    } finally {
      setReading(false)
    }
  }

  async function go() {
    if (!ready || job) return
    setErr('')
    if (!isFree && coins < price) return openCoinShop({ code: 'NOT_ENOUGH_COINS', need: price, action: 'test' })
    const ctrl = new AbortController()
    abort.current = ctrl
    const state = { list: [], count, done: false, id: null }
    setJob({ ...state })
    let failed = null
    let doneId = null
    try {
      const ran = await aiQuiz(
        {
          topic: topic.trim().slice(0, QUIZ_TOPIC_MAX),
          ...(file ? { source: docText(doc), sourceName: doc.fileName } : {}),
          count,
          options,
          level,
          lang,
          ...(subject.trim() ? { subject: subject.trim() } : {}),
          timeLimit: time,
        },
        {
          signal: ctrl.signal,
          price,
          onEvent: (ev) => {
            if (ev.type === 'question') {
              state.list = [...state.list, ev.question]
              setJob({ ...state })
            } else if (ev.type === 'done') doneId = ev.id
            else if (ev.type === 'error') failed = ev.message
          },
        },
      )
      if (ran === null) return setJob(null)
      if (failed || !doneId) throw new Error(failed || t('qz.err.failed'))
      setJob({ ...state, done: true })
      notify?.(t('qz.made', { n: state.list.length }))
      setTimeout(() => onMade(doneId), 650)
    } catch (e) {
      setJob(null)
      if (e.name !== 'AbortError') setErr(e.message || t('qz.err.failed'))
    }
  }

  if (job) {
    const n = job.list.length
    const pct = Math.round((n / job.count) * 100)
    return (
      <div className="qz-live" aria-live="polite">
        <div className="qz-live-head">
          <div className="qz-live-ring" style={{ '--p': pct }}>
            <svg viewBox="0 0 44 44" aria-hidden="true">
              <circle cx="22" cy="22" r="19" />
              <circle cx="22" cy="22" r="19" className="on" />
            </svg>
            <b>{pct}%</b>
          </div>
          <div className="qz-live-text">
            <b>{job.done ? t('qz.live.done') : t('qz.live.title')}</b>
            <span>{t('qz.live.sub', { n, total: job.count })}</span>
          </div>
          {!job.done && (
            <button type="button" className="qz-btn ghost sm" onClick={() => abort.current?.abort()}>
              <X size={14} weight="bold" /> {t('qz.cancel')}
            </button>
          )}
        </div>
        <div className="qz-live-list">
          {job.list.map((q, i) => (
            <div key={i} className="qz-live-q" style={{ '--i': i % 6 }}>
              <span className="qz-live-n">{i + 1}</span>
              <div>
                <p>{q.q}</p>
                <div className="qz-live-opts">
                  {q.o.map((o, k) => (
                    <span key={k} className={k === q.a ? 'ok' : ''}>
                      <i>{LETTERS[k]}</i>
                      {o}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
          {!job.done && (
            <div className="qz-live-q ghost">
              <span className="qz-live-n">{n + 1}</span>
              <div>
                <p className="qz-shimmer" />
                <p className="qz-shimmer short" />
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  const seg = (
      <div className="qz-seg qz-source" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'topic'} className={mode === 'topic' ? 'on' : ''} onClick={() => setMode('topic')}>
          <TextAlignLeft size={16} weight="bold" /> {t('qz.fromTopic')}
        </button>
        <button type="button" role="tab" aria-selected={mode === 'file'} className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')}>
          <FileArrowUp size={16} weight="bold" /> {t('qz.fromFile')}
        </button>
        <button type="button" role="tab" aria-selected={mode === 'manual'} className={mode === 'manual' ? 'on' : ''} onClick={() => setMode('manual')}>
          <PencilSimpleLine size={16} weight="bold" /> {t('qz.fromHand')}
        </button>
      </div>
  )
  if (mode === 'manual') {
    return (
      <div className="qz-composer">
        {seg}
        <Manual notify={notify} onMade={onMade} />
      </div>
    )
  }

  return (
    <div className="qz-composer">
      {seg}

      {mode === 'topic' ? (
        <div className="qz-topic">
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value.slice(0, QUIZ_TOPIC_MAX))}
            placeholder={t('qz.topicPh')}
            rows={3}
            onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && go()}
          />
          <div className="qz-examples">
            {EXAMPLES().map((x) => (
              <button key={x} type="button" onClick={() => setTopic(x)}>
                {x}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="qz-filebox">
          {doc ? (
            <div className="qz-file">
              <span className="qz-file-ext">{doc.ext}</span>
              <div>
                <b>{doc.fileName}</b>
                <small>{t('qz.fileWords', { n: formatNumber(doc.words) })}</small>
              </div>
              <button type="button" className="qz-icon-btn" onClick={() => setDoc(null)} aria-label={t('qz.remove')}>
                <X size={16} weight="bold" />
              </button>
            </div>
          ) : (
            <label
              className={`qz-drop ${drag ? 'drag' : ''} ${reading ? 'busy' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDrag(true)
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDrag(false)
                pick(e.dataTransfer.files?.[0])
              }}
            >
              <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0])} />
              <span className="qz-drop-icon">
                <FileArrowUp size={26} weight="duotone" />
              </span>
              <b>{reading ? t('qz.reading') : t('qz.dropTitle')}</b>
              <small>{t('qz.dropSub', { mb: MAX_MB })}</small>
            </label>
          )}
          <input className="qz-input" value={topic} onChange={(e) => setTopic(e.target.value.slice(0, QUIZ_TOPIC_MAX))} placeholder={t('qz.focusPh')} />
          <p className="qz-privacy">
            <ShieldCheck size={14} weight="fill" /> {t('qz.filePrivacy')}
          </p>
        </div>
      )}

      <div className="qz-grid">
        <div className="qz-field">
          <span className="qz-label">{t('qz.count')}</span>
          <Stepper value={count} onChange={setCount} min={QUIZ_COUNT.min} max={QUIZ_COUNT.max} />
          <div className="qz-chips">
            {QUIZ_STEPS.map((n) => (
              <button key={n} type="button" className={n === count ? 'on' : ''} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="qz-field">
          <span className="qz-label">{t('qz.options')}</span>
          <div className="qz-optpick">
            {QUIZ_OPTIONS.map((n) => (
              <button key={n} type="button" className={n === options ? 'on' : ''} onClick={() => setOptions(n)} aria-pressed={n === options}>
                <span className="qz-letters">
                  {LETTERS.slice(0, n).map((l) => (
                    <i key={l}>{l}</i>
                  ))}
                </span>
                <small>{t('qz.optionsN', { n })}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="qz-field">
          <span className="qz-label">{t('qz.level')}</span>
          <div className="qz-seg small">
            {QUIZ_LEVELS.map((l) => (
              <button key={l} type="button" className={l === level ? 'on' : ''} onClick={() => setLevel(l)}>
                {t(`qz.level.${l}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="qz-field">
          <span className="qz-label">{t('qz.time')}</span>
          <select className="qz-select" value={time} onChange={(e) => setTime(Number(e.target.value))}>
            {QUIZ_TIMES.map((m) => (
              <option key={m} value={m}>
                {timeText(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="qz-field">
          <span className="qz-label">{t('qz.lang')}</span>
          <DeckLangPicker langs={langs} value={lang} onChange={setLang} />
        </div>

        <div className="qz-field">
          <span className="qz-label">{t('qz.subject')}</span>
          <input className="qz-input" value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 160))} placeholder={t('qz.subjectPh')} />
        </div>
      </div>

      {err && (
        <p className="qz-err" role="alert">
          {err}
        </p>
      )}

      <div className="qz-go">
        <div className="qz-price">
          {isFree ? (
            <span className="qz-free">
              <Gift size={16} weight="fill" /> {t('qz.freeFirst')}
            </span>
          ) : (
            <span className="qz-cost">
              <CoinIcon size={16} /> {price} <small>{t('qz.perTest', { n: count })}</small>
            </span>
          )}
          {free && count > QUIZ_FREE_MAX && <small className="qz-free-hint">{t('qz.freeUpTo', { n: QUIZ_FREE_MAX })}</small>}
        </div>
        <button type="button" className="qz-btn primary lg" disabled={!ready} onClick={go}>
          <Sparkle size={18} weight="fill" /> {t('qz.create')}
        </button>
      </div>
    </div>
  )
}

/** «Qölda»: the teacher's own test — no AI, free. Written question by question or brought from a file. */
function Manual({ onMade, notify }) {
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [options, setOptions] = useState(4)
  const [letters, setLetters] = useState('latin')
  const [time, setTime] = useState(30)
  const [busy, setBusy] = useState(null)

  async function make(start) {
    if (busy) return
    setBusy(start)
    try {
      const q = await createQuiz({ options, letters, title: title.trim() || t('qz.manualTitle'), subject: subject.trim(), timeLimit: time, lang: defaultDeckLang() })
      onMade(q.id, start)
    } catch (e) {
      notify?.(e.message)
      setBusy(null)
    }
  }

  return (
    <div className="qz-manual">
      <div className="qz-two">
        <label className="qz-field">
          <span className="qz-label">{t('qz.set.title')}</span>
          <input className="qz-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 160))} placeholder={t('qz.man.titlePh')} />
        </label>
        <label className="qz-field">
          <span className="qz-label">{t('qz.subject')}</span>
          <input className="qz-input" value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 160))} placeholder={t('qz.subjectPh')} />
        </label>
      </div>
      <div className="qz-grid">
        <div className="qz-field">
          <span className="qz-label">{t('qz.options')}</span>
          <div className="qz-optpick six">
            {[2, 3, 4, 5, 6].map((n) => (
              <button key={n} type="button" className={n === options ? 'on' : ''} onClick={() => setOptions(n)} aria-pressed={n === options}>
                <span className="qz-letters">
                  {LETTER_STYLES[letters].slice(0, n).map((l) => (
                    <i key={l}>{l}</i>
                  ))}
                </span>
              </button>
            ))}
          </div>
          <small className="qz-hint light">{t('qz.man.optionsHint')}</small>
        </div>
        <div className="qz-field">
          <span className="qz-label">{t('qz.letters')}</span>
          <div className="qz-letterpick">
            {Object.keys(LETTER_STYLES).map((k) => (
              <button key={k} type="button" className={letters === k ? 'on' : ''} onClick={() => setLetters(k)} aria-pressed={letters === k}>
                {LETTER_STYLES[k].slice(0, 4).map((l) => (
                  <i key={l}>{l}</i>
                ))}
              </button>
            ))}
          </div>
        </div>
        <div className="qz-field">
          <span className="qz-label">{t('qz.time')}</span>
          <select className="qz-select" value={time} onChange={(e) => setTime(Number(e.target.value))}>
            {QUIZ_TIMES.map((m) => (
              <option key={m} value={m}>
                {timeText(m)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="qz-man-go">
        <button type="button" className="qz-man-card" onClick={() => make('write')} disabled={Boolean(busy)}>
          <span className="qz-man-icon">
            <PencilSimpleLine size={22} weight="duotone" />
          </span>
          <b>{t('qz.man.write')}</b>
          <small>{t('qz.man.writeX')}</small>
          <ArrowRight className="qz-man-arrow" size={16} weight="bold" />
        </button>
        <button type="button" className="qz-man-card" onClick={() => make('import')} disabled={Boolean(busy)}>
          <span className="qz-man-icon">
            <ClipboardText size={22} weight="duotone" />
          </span>
          <b>{t('qz.man.import')}</b>
          <small>{t('qz.man.importX')}</small>
          <ArrowRight className="qz-man-arrow" size={16} weight="bold" />
        </button>
      </div>
      <p className="qz-privacy">
        <Gift size={14} weight="fill" /> {t('qz.man.free')}
      </p>
    </div>
  )
}

function QuizCard({ q, onOpen }) {
  return (
    <button type="button" className="qz-card" onClick={() => onOpen(q.id)}>
      <div className="qz-card-top">
        <StatusChip status={q.status} />
        {q.free && <span className="qz-tag">{t('qz.freeTag')}</span>}
      </div>
      <b className="qz-card-title">{q.title || t('qz.untitled')}</b>
      {q.subject && <span className="qz-card-sub">{q.subject}</span>}
      <div className="qz-card-meta">
        <span>
          <Exam size={15} weight="duotone" /> {t('qz.nQuestions', { n: q.count })}
        </span>
        <span>
          <Users size={15} weight="duotone" /> {formatNumber(q.finished)}
          {q.started > q.finished && <em> +{q.started - q.finished}</em>}
        </span>
        {q.avg != null && (
          <span>
            <ChartLineUp size={15} weight="duotone" /> {q.avg}%
          </span>
        )}
        {q.timeLimit > 0 && (
          <span>
            <Timer size={15} weight="duotone" /> {t('qz.min', { n: q.timeLimit })}
          </span>
        )}
      </div>
      <span className="qz-card-go">
        <ArrowRight size={16} weight="bold" />
      </span>
    </button>
  )
}

export default function QuizView({ notify }) {
  const [openId, setOpenId] = useState(() => sessionStorage.getItem(OPEN_KEY))
  const [start, setStart] = useState(null) // 'write' | 'import': a new hand-made test opens in its editor
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [making, setMaking] = useState(false)

  useEffect(() => {
    if (openId) sessionStorage.setItem(OPEN_KEY, openId)
    else sessionStorage.removeItem(OPEN_KEY)
  }, [openId])

  const load = () =>
    myQuizzes()
      .then((r) => {
        setData(r)
        setError('')
      })
      .catch((e) => setError(e.message))
  useEffect(() => {
    if (!openId) load()
  }, [openId])

  async function manual() {
    if (making) return
    setMaking(true)
    try {
      const q = await createQuiz({ options: 4, title: t('qz.manualTitle'), lang: defaultDeckLang() })
      setStart('write')
      setOpenId(q.id)
    } catch (e) {
      notify?.(e.message)
    } finally {
      setMaking(false)
    }
  }

  if (openId) return <QuizDetail key={openId} id={openId} start={start} onBack={() => (setStart(null), setOpenId(null))} notify={notify} />

  const list = data?.quizzes ?? []
  const free = data?.free ?? false
  const stats = list.reduce((a, q) => ({ tests: a.tests + 1, students: a.students + q.finished }), { tests: 0, students: 0 })

  return (
    <div className="qz">
      <section className="qz-hero">
        <div className="qz-hero-bg" aria-hidden="true">
          <i className="a" />
          <i className="b" />
          <span className="qz-hero-grid" />
        </div>
        <div className="qz-hero-head">
          <span className="qz-eyebrow">
            <GraduationCap size={15} weight="fill" /> {t('qz.eyebrow')}
          </span>
          <h1>
            {t('qz.title1')} <em>{t('qz.title2')}</em>
          </h1>
          <p>{t('qz.sub')}</p>
          <div className="qz-perks">
            <span>
              <Lightning size={14} weight="fill" /> {t('qz.perk.ai')}
            </span>
            <span>
              <LinkSimple size={14} weight="bold" /> {t('qz.perk.link')}
            </span>
            <span>
              <ChartLineUp size={14} weight="bold" /> {t('qz.perk.stats')}
            </span>
            <span>
              <SealCheck size={14} weight="fill" /> {t('qz.perk.otm')}
            </span>
          </div>
          {free && (
            <div className="qz-free-banner">
              <Gift size={18} weight="fill" />
              <span>{t('qz.freeBanner', { n: QUIZ_FREE_MAX })}</span>
            </div>
          )}
        </div>
        <Composer
          free={free}
          notify={notify}
          onMade={(id, how) => {
            setStart(how ?? null)
            setOpenId(id)
          }}
        />
      </section>

      <section className="qz-mine">
        <div className="qz-mine-head">
          <div>
            <h2>{t('qz.mine')}</h2>
            {list.length > 0 && <small>{t('qz.mineSub', { tests: stats.tests, students: formatNumber(stats.students) })}</small>}
          </div>
          <button type="button" className="qz-btn ghost" onClick={manual} disabled={making}>
            <PencilSimpleLine size={16} weight="bold" /> {t('qz.manual')}
          </button>
        </div>
        {error && <p className="qz-err">{error}</p>}
        {!data && !error ? (
          <div className="qz-cards">
            {[0, 1, 2].map((i) => (
              <div key={i} className="qz-card skeleton" />
            ))}
          </div>
        ) : list.length ? (
          <div className="qz-cards">
            {list.map((q) => (
              <QuizCard key={q.id} q={q} onOpen={setOpenId} />
            ))}
          </div>
        ) : (
          <div className="qz-how">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="qz-how-step">
                <span>{n}</span>
                <b>{t(`qz.how.${n}.t`)}</b>
                <small>{t(`qz.how.${n}.x`)}</small>
              </div>
            ))}
            <p className="qz-how-note">
              <CheckCircle size={15} weight="fill" /> {t('qz.how.note')}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
