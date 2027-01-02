// The teacher's desk: what the test is about on the left, its settings below, and on the dark side panel the
// test as a student will see it, the price and the one button. «Qölda» needs no AI and is free.
import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight, Books, ChartBar, ClipboardText, Clock, FileArrowUp, Gift, ListChecks, ListNumbers, Minus, PencilSimpleLine, Plus, ShieldCheck, Sparkle, TextAlignLeft, Timer, Translate, X,
} from '@phosphor-icons/react'
import { formatNumber, t } from '../i18n/index.js'
import { aiQuiz, openCoinShop, syncCoins, useWallet } from '../coins.js'
import { CoinIcon } from '../components/Coins.jsx'
import { DeckLangPicker, deckLangs, defaultDeckLang } from '../home/DeckLang.jsx'
import { ACCEPT, DocError, MAX_MB, readDocument } from '../home/docSource.js'
import { useNoReload } from '../lib/reloadGuard.js'
import { LETTERS, LETTER_STYLES, QUIZ_COUNT, QUIZ_FREE_MAX, QUIZ_LEVELS, QUIZ_OPTIONS, QUIZ_SOURCE_MAX, QUIZ_STEPS, QUIZ_TIMES, QUIZ_TOPIC_MAX, quizPrice } from '../../shared/quiz.js'
import { createQuiz } from './api.js'
import QuizProgress from './QuizProgress.jsx'
import { clock, timeText } from './parts.jsx'

const EXAMPLES = () => t('qz.examples').split('|')
/** The settings of the last test: a teacher usually wants the same again. */
const PREFS_KEY = 'qalamai.qz.prefs'
function readPrefs() {
  let p = {}
  try {
    p = JSON.parse(localStorage.getItem(PREFS_KEY)) ?? {}
  } catch {}
  return {
    count: p.count >= QUIZ_COUNT.min && p.count <= QUIZ_COUNT.max ? p.count : QUIZ_COUNT.default,
    options: QUIZ_OPTIONS.includes(p.options) ? p.options : 4,
    level: QUIZ_LEVELS.includes(p.level) ? p.level : 'mixed',
    time: QUIZ_TIMES.includes(p.time) ? p.time : 30,
  }
}
/** Roughly what the AI is asked for (server/src/modules/ai/quiz.js LEVEL_RULES): easy, medium, hard. */
const MIX = { easy: [7, 3, 0], medium: [2, 6, 2], hard: [0, 3, 7], mixed: [3, 4.5, 2.5] }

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

/** One setting: its name on the left, the control on the right. */
function Row({ icon: Icon, label, children }) {
  return (
    <div className="qz-row">
      <span className="qz-row-label">
        <Icon size={18} weight="duotone" /> {label}
      </span>
      <div className="qz-row-ctl">{children}</div>
    </div>
  )
}

const Seg = ({ value, onChange, items, label }) => (
  <div className="qz-seg small" role="group" aria-label={label}>
    {items.map(([v, text]) => (
      <button key={v} type="button" className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>
        {text}
      </button>
    ))}
  </div>
)

const TimeSelect = ({ value, onChange }) => (
  <select className="qz-select" value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={t('qz.time')}>
    {QUIZ_TIMES.map((m) => (
      <option key={m} value={m}>
        {timeText(m)}
      </option>
    ))}
  </select>
)

/** The test as a student will see it, following the settings as they change. */
function Preview({ title, count, options, letters = LETTERS, time, level }) {
  return (
    <div className="qz-pv" aria-hidden="true">
      <span className="qz-pv-cap">{t('qz.pv.title')}</span>
      <div className="qz-pv-sheet">
        <div className="qz-pv-top">
          <b>{title}</b>
          <span>
            <Timer size={13} weight="bold" /> {time ? clock(time * 60) : '∞'}
          </span>
        </div>
        <div className="qz-pv-bar">
          <i />
          <small>{count ? `1 / ${count}` : '1'}</small>
        </div>
        <i className="qz-pv-line" />
        <i className="qz-pv-line short" />
        <div className="qz-pv-opts">
          {letters.slice(0, options).map((l, i) => (
            <span key={l} className={i === 1 ? 'on' : ''}>
              <b>{l}</b>
              <i style={{ width: `${[62, 78, 50, 70, 56, 66][i]}%` }} />
            </span>
          ))}
        </div>
      </div>
      {level && (
        <div className="qz-pv-mix">
          <div className="qp-mix">
            {MIX[level].map((x, i) => (
              <i key={i} className={QUIZ_LEVELS[i]} style={{ flexGrow: x }} />
            ))}
          </div>
          <div className="qp-legend">
            {QUIZ_LEVELS.slice(0, 3).map((l, i) => (
              <span key={l} className={`${l} ${MIX[level][i] ? '' : 'off'}`}>
                {t(`qz.level.${l}`)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default function Composer({ free, onMade, notify }) {
  const { coins } = useWallet()
  const [prefs] = useState(readPrefs)
  const [mode, setMode] = useState('topic') // topic | file | manual
  const [topic, setTopic] = useState(() => {
    // the topic typed in the Telegram bot («Test yaratiş»), handed over by src/tgapp.js
    const v = sessionStorage.getItem('qalamai.qz.topic') ?? ''
    sessionStorage.removeItem('qalamai.qz.topic')
    return v
  })
  const [doc, setDoc] = useState(null)
  const [reading, setReading] = useState(false)
  const [drag, setDrag] = useState(false)
  const [count, setCount] = useState(prefs.count)
  const [options, setOptions] = useState(prefs.options)
  const [level, setLevel] = useState(prefs.level)
  const [lang, setLang] = useState(defaultDeckLang)
  const [subject, setSubject] = useState('')
  const [time, setTime] = useState(prefs.time)
  const [err, setErr] = useState('')
  const [job, setJob] = useState(null) // { list: [], count, phase, done, paid }
  const abort = useRef(null)
  const langs = useMemo(deckLangs, [])
  useNoReload(Boolean(job && !job.done))

  const file = mode === 'file' && doc
  const isFree = free && count <= QUIZ_FREE_MAX
  const price = quizPrice({ count, file: Boolean(file) })
  const ready = mode === 'topic' ? topic.trim().length >= 3 : Boolean(doc)

  async function pick(f) {
    if (!f) return
    setErr('')
    setMode('file')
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
    const state = { list: [], count, phase: 'read', done: false, paid: false }
    localStorage.setItem(PREFS_KEY, JSON.stringify({ count, options, level, time }))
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
            } else if (ev.type === 'start') {
              state.paid = ev.cost > 0
              setJob({ ...state })
            } else if (ev.type === 'phase') {
              state.phase = ev.phase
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
      setTimeout(() => onMade(doneId), 1100)
    } catch (e) {
      setJob(null)
      if (e.name !== 'AbortError') return setErr(e.message || t('qz.err.failed'))
      // stopped: the server gives the coins back on its own
      if (state.paid) setTimeout(() => syncCoins().catch(() => {}), 1500)
    }
  }

  const tabs = (
    <div className="qz-seg qz-source" role="tablist">
      {[
        ['topic', TextAlignLeft, 'qz.fromTopic'],
        ['file', FileArrowUp, 'qz.fromFile'],
        ['manual', PencilSimpleLine, 'qz.fromHand'],
      ].map(([m, Icon, key]) => (
        <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
          <Icon size={17} weight="bold" /> {t(key)}
        </button>
      ))}
    </div>
  )
  if (mode === 'manual') return <Manual tabs={tabs} notify={notify} onMade={onMade} />

  const title = topic.trim() || doc?.fileName?.replace(/\.[^.]+$/, '') || ''
  return (
    <section
      className={`qz-desk ${drag ? 'drag' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setDrag(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return
        e.preventDefault()
        setDrag(false)
        pick(e.dataTransfer.files[0])
      }}
    >
      {job && <QuizProgress job={job} title={title} options={options} words={file ? doc.words : 0} onCancel={() => abort.current?.abort()} />}
      <div className="qz-desk-main">
        {tabs}
        {mode === 'topic' ? (
          <div className="qz-topic">
            <textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value.slice(0, QUIZ_TOPIC_MAX))}
              placeholder={t('qz.topicPh')}
              aria-label={t('qz.fromTopic')}
              rows={4}
              onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && go()}
            />
            {!topic.trim() && (
              <div className="qz-examples">
                {EXAMPLES().map((x) => (
                  <button key={x} type="button" onClick={() => setTopic(x)}>
                    {x}
                  </button>
                ))}
              </div>
            )}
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
              <label className={`qz-drop ${reading ? 'busy' : ''}`}>
                <input type="file" accept={ACCEPT} onChange={(e) => pick(e.target.files?.[0])} />
                <span className="qz-drop-icon">
                  <FileArrowUp size={24} weight="duotone" />
                </span>
                <b>{reading ? t('qz.reading') : t('qz.dropTitle')}</b>
                <small>{t('qz.dropSub', { mb: MAX_MB })}</small>
              </label>
            )}
            <input className="qz-input" value={topic} onChange={(e) => setTopic(e.target.value.slice(0, QUIZ_TOPIC_MAX))} placeholder={t('qz.focusPh')} aria-label={t('qz.focusPh')} />
            <p className="qz-privacy">
              <ShieldCheck size={14} weight="fill" /> {t('qz.filePrivacy')}
            </p>
          </div>
        )}

        <div className="qz-rows">
          <Row icon={ListNumbers} label={t('qz.count')}>
            <Stepper value={count} onChange={setCount} min={QUIZ_COUNT.min} max={QUIZ_COUNT.max} />
            <div className="qz-chips">
              {QUIZ_STEPS.map((n) => (
                <button key={n} type="button" className={n === count ? 'on' : ''} onClick={() => setCount(n)}>
                  {n}
                </button>
              ))}
            </div>
          </Row>
          <Row icon={ListChecks} label={t('qz.options')}>
            <Seg label={t('qz.options')} value={options} onChange={setOptions} items={QUIZ_OPTIONS.map((n) => [n, `A – ${LETTERS[n - 1]}`])} />
          </Row>
          <Row icon={ChartBar} label={t('qz.level')}>
            <Seg label={t('qz.level')} value={level} onChange={setLevel} items={QUIZ_LEVELS.map((l) => [l, t(`qz.level.${l}`)])} />
          </Row>
          <Row icon={Clock} label={t('qz.time')}>
            <TimeSelect value={time} onChange={setTime} />
          </Row>
          <Row icon={Translate} label={t('qz.lang')}>
            <DeckLangPicker langs={langs} value={lang} onChange={setLang} />
          </Row>
          <Row icon={Books} label={t('qz.subject')}>
            <input className="qz-input" value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 160))} placeholder={t('qz.subjectPh')} aria-label={t('qz.subject')} />
          </Row>
        </div>
      </div>

      <aside className="qz-side go">
        <Preview title={title || t('qz.pv.topic')} count={count} options={options} time={time} level={level} />
        <div className="qz-buy">
          {err && (
            <p className="qz-err" role="alert">
              {err}
            </p>
          )}
          <div className="qz-price">
            {isFree ? (
              <span className="qz-free">
                <Gift size={17} weight="fill" /> {t('qz.freeFirst')}
              </span>
            ) : (
              <span className="qz-cost">
                <CoinIcon size={20} /> {price} <small>{t('qz.perTest', { n: count })}</small>
              </span>
            )}
            {free && count > QUIZ_FREE_MAX && <small className="qz-free-hint">{t('qz.freeUpTo', { n: QUIZ_FREE_MAX })}</small>}
          </div>
          <button type="button" className="qz-btn primary lg" disabled={!ready || Boolean(job)} onClick={go}>
            <Sparkle size={18} weight="fill" /> {t('qz.create')}
          </button>
          {!ready && <small className="qz-need">{t(mode === 'topic' ? 'qz.need.topic' : 'qz.need.file')}</small>}
        </div>
      </aside>
    </section>
  )
}

/** «Qölda»: the teacher's own test — no AI, free. Written question by question or brought from a file. */
function Manual({ tabs, onMade, notify }) {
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
    <section className="qz-desk">
      <div className="qz-desk-main">
        {tabs}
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
        <div className="qz-rows">
          <Row icon={TextAlignLeft} label={t('qz.set.title')}>
            <input className="qz-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 160))} placeholder={t('qz.man.titlePh')} aria-label={t('qz.set.title')} />
          </Row>
          <Row icon={Books} label={t('qz.subject')}>
            <input className="qz-input" value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 160))} placeholder={t('qz.subjectPh')} aria-label={t('qz.subject')} />
          </Row>
          <Row icon={ListChecks} label={t('qz.options')}>
            <Seg label={t('qz.options')} value={options} onChange={setOptions} items={[2, 3, 4, 5, 6].map((n) => [n, n])} />
            <small className="qz-hint light">{t('qz.man.optionsHint')}</small>
          </Row>
          <Row icon={ListNumbers} label={t('qz.letters')}>
            <Seg label={t('qz.letters')} value={letters} onChange={setLetters} items={Object.keys(LETTER_STYLES).map((k) => [k, LETTER_STYLES[k].slice(0, 3).join(' ')])} />
          </Row>
          <Row icon={Clock} label={t('qz.time')}>
            <TimeSelect value={time} onChange={setTime} />
          </Row>
        </div>
      </div>
      <aside className="qz-side">
        <Preview title={title.trim() || t('qz.manualTitle')} options={options} letters={LETTER_STYLES[letters]} time={time} />
        <div className="qz-buy">
          <span className="qz-free">
            <Gift size={17} weight="fill" /> {t('qz.man.free')}
          </span>
        </div>
      </aside>
    </section>
  )
}
