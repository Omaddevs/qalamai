// The student's page: qalamai.uz/t/<code>. The cover says what the test is; a student signs up or in
// (and comes back here), gives their name and starts. Answers are saved as they are picked, the clock
// is the server's, leaving the tab is counted for the teacher, and the end screen shows as much as
// the teacher allowed. The test's owner gets a preview that runs only in this browser.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Exam, Timer, ListNumbers, Trophy, ArrowRight, ArrowLeft, SignIn, UserPlus, CheckCircle, XCircle, Info, Lock, Flag, SquaresFour, X, Warning, Check, CloudCheck, CloudArrowUp, Eye,
  GraduationCap, ChalkboardTeacher, Sparkle, Play, ShieldCheck, ArrowCounterClockwise,
} from '@phosphor-icons/react'
import { Wordmark } from '../components/ui.jsx'
import { formatNumber, t } from '../i18n/index.js'
import { go } from '../nav.js'
import { pathOf } from '../landing/pages.js'
import { applySeo, NOINDEX } from '../seo.js'
import { LETTERS, LETTER_STYLES, letterOf, scoreOf } from '../../shared/quiz.js'
import { finishQuiz, quizCover, rememberReturn, saveAnswers, startQuiz } from './api.js'
import { Grade, clock, timeText } from './parts.jsx'
import './take.css'

const SAVE_DELAY = 700
const localKey = (id) => `qalam.qz.run.${id}`

/* ───────── the cover ───────── */

function NameDialog({ cover, me, onStart, onClose }) {
  const parts = (me?.name ?? '').trim().split(/\s+/)
  const [first, setFirst] = useState(parts[0] ?? '')
  const [last, setLast] = useState(parts.slice(1).join(' '))
  const [group, setGroup] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ok = first.trim() && last.trim()
  async function submit(e) {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true)
    setErr('')
    try {
      await onStart({ firstName: first.trim(), lastName: last.trim(), ...(cover.askGroup ? { group: group.trim() } : {}) })
    } catch (ex) {
      setErr(ex.message)
      setBusy(false)
    }
  }
  return (
    <div className="tq-modal-back" onClick={onClose}>
      <form className="tq-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="tq-x" onClick={onClose} aria-label={t('qz.closeBtn')}>
          <X size={18} weight="bold" />
        </button>
        <span className="tq-modal-icon">
          <GraduationCap size={26} weight="duotone" />
        </span>
        <h2>{t('tq.who.title')}</h2>
        <p>{t('tq.who.sub')}</p>
        <label>
          <span>{t('tq.who.last')}</span>
          <input value={last} onChange={(e) => setLast(e.target.value.slice(0, 60))} autoComplete="family-name" autoFocus placeholder={t('tq.who.lastPh')} />
        </label>
        <label>
          <span>{t('tq.who.first')}</span>
          <input value={first} onChange={(e) => setFirst(e.target.value.slice(0, 60))} autoComplete="given-name" placeholder={t('tq.who.firstPh')} />
        </label>
        {cover.askGroup && (
          <label>
            <span>
              {t('tq.who.group')} <em>{t('tq.optional')}</em>
            </span>
            <input value={group} onChange={(e) => setGroup(e.target.value.slice(0, 40))} placeholder={t('tq.who.groupPh')} />
          </label>
        )}
        {cover.timeLimit > 0 && (
          <p className="tq-modal-warn">
            <Timer size={15} weight="fill" /> {t('tq.who.clock', { n: cover.timeLimit })}
          </p>
        )}
        {err && <p className="tq-err">{err}</p>}
        <button type="submit" className="tq-btn primary lg" disabled={!ok || busy}>
          <Play size={17} weight="fill" /> {busy ? t('tq.starting') : t('tq.start')}
        </button>
      </form>
    </div>
  )
}

function Cover({ cover, me, onBegin, onPreview }) {
  const [asking, setAsking] = useState(false)
  const here = window.location.pathname
  const toAuth = (id) => {
    rememberReturn(here)
    go(pathOf(id))
  }
  const blocked = cover.state !== 'open'
  return (
    <div className="tq-cover">
      <div className="tq-cover-card">
        <div className="tq-cover-top">
          <span className="tq-badge">
            <Exam size={14} weight="fill" /> {t('tq.badge')}
          </span>
          {cover.subject && <span className="tq-subject">{cover.subject}</span>}
        </div>
        <h1>{cover.title || t('qz.untitled')}</h1>
        <div className="tq-teacher">
          <ChalkboardTeacher size={18} weight="duotone" />
          <span>
            {cover.teacher && <b>{cover.teacher}</b>}
            {cover.institution && <small>{cover.institution}</small>}
          </span>
        </div>
        <div className="tq-facts">
          <div>
            <ListNumbers size={20} weight="duotone" />
            <b>{cover.count}</b>
            <small>{t('tq.fact.questions')}</small>
          </div>
          <div>
            <Timer size={20} weight="duotone" />
            <b>{cover.timeLimit ? clock(cover.timeLimit * 60).replace(/:00$/, '') : '∞'}</b>
            <small>{cover.timeLimit ? t('tq.fact.minutes') : t('qz.noLimit')}</small>
          </div>
          <div>
            <SquaresFour size={20} weight="duotone" />
            <b>{`${letterOf(cover.letters, 0)}–${letterOf(cover.letters, (cover.options || 4) - 1)}`}</b>
            <small>{t('tq.fact.options')}</small>
          </div>
          <div>
            <Trophy size={20} weight="duotone" />
            <b>{cover.maxScore}</b>
            <small>{t('tq.fact.points')}</small>
          </div>
        </div>

        {cover.owner && (
          <div className="tq-owner">
            <Eye size={18} weight="duotone" />
            <span>{t('tq.owner')}</span>
            <button type="button" className="tq-btn ghost sm" onClick={onPreview}>
              {t('tq.preview')}
            </button>
          </div>
        )}

        {blocked ? (
          <div className="tq-closed">
            <Lock size={20} weight="duotone" />
            <span>{cover.state === 'draft' ? t('tq.draft') : t('tq.closed')}</span>
          </div>
        ) : (
          <>
            <ul className="tq-rules">
              <li>
                <CheckCircle size={16} weight="fill" /> {t('tq.rule.once')}
              </li>
              {cover.timeLimit > 0 && (
                <li>
                  <Timer size={16} weight="fill" /> {t('tq.rule.time', { n: cover.timeLimit })}
                </li>
              )}
              <li>
                <CloudCheck size={16} weight="fill" /> {t('tq.rule.saved')}
              </li>
              <li>
                <ShieldCheck size={16} weight="fill" /> {t('tq.rule.tab')}
              </li>
            </ul>
            {me ? (
              cover.owner ? null : (
                <button type="button" className="tq-btn primary lg wide" onClick={() => setAsking(true)}>
                  <Play size={18} weight="fill" /> {t('tq.begin')}
                </button>
              )
            ) : (
              <div className="tq-auth">
                <p>{t('tq.needAccount')}</p>
                <button type="button" className="tq-btn primary lg wide" onClick={() => toAuth('signup')}>
                  <UserPlus size={18} weight="bold" /> {t('tq.signup')}
                </button>
                <button type="button" className="tq-btn ghost wide" onClick={() => toAuth('login')}>
                  <SignIn size={17} weight="bold" /> {t('tq.login')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {asking && <NameDialog cover={cover} me={me} onClose={() => setAsking(false)} onStart={onBegin} />}
    </div>
  )
}

/* ───────── the run ───────── */

function Run({ cover, run, preview, onDone }) {
  const questions = run.questions
  const [i, setI] = useState(() => Math.max(0, questions.findIndex((q) => run.answers[q.id] == null)))
  const [answers, setAnswers] = useState(() => {
    try {
      return { ...JSON.parse(localStorage.getItem(localKey(run.id)) || '{}'), ...run.answers }
    } catch {
      return { ...run.answers }
    }
  })
  const [flags, setFlags] = useState(() => new Set())
  const [grid, setGrid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [saveState, setSaveState] = useState('saved') // saved | saving | offline
  const [leaveNote, setLeaveNote] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const leaves = useRef(run.leaves ?? 0)
  const dirty = useRef({})
  const timer = useRef(null)
  const skew = useMemo(() => (run.now ? new Date(run.now).getTime() - Date.now() : 0), [run.now])
  const deadline = run.deadlineAt ? new Date(run.deadlineAt).getTime() : null
  const [now, setNow] = useState(() => Date.now() + skew)
  const left = deadline ? Math.max(0, Math.round((deadline - now) / 1000)) : null
  const answered = questions.filter((q) => answers[q.id] != null).length
  const q = questions[i]

  const flush = useCallback(async () => {
    if (preview) return
    const batch = dirty.current
    if (!Object.keys(batch).length && !leaves.current) return
    dirty.current = {}
    setSaveState('saving')
    try {
      await saveAnswers(cover.code, batch, leaves.current)
      setSaveState('saved')
    } catch {
      dirty.current = { ...batch, ...dirty.current }
      setSaveState('offline')
    }
  }, [cover.code, preview])

  const finish = useCallback(
    async (auto = false) => {
      if (finishing) return
      setFinishing(true)
      clearTimeout(timer.current)
      try {
        if (preview) {
          const key = new Map(preview.questions.map((p) => [p.id, p.a]))
          const correct = questions.filter((x) => answers[x.id] === key.get(x.id)).length
          onDone({
            preview: true,
            reveal: 'full',
            total: questions.length,
            correct,
            maxScore: cover.maxScore,
            ...scoreOf(correct, questions.length, cover.maxScore),
            review: questions.map((x) => {
              const full = preview.questions.find((p) => p.id === x.id)
              return { id: x.id, q: x.q, o: x.o, a: full.a, e: full.e, picked: answers[x.id] ?? null }
            }),
          })
          return
        }
        const result = await finishQuiz(cover.code, answers, leaves.current)
        localStorage.removeItem(localKey(run.id))
        onDone(result, auto)
      } catch (e) {
        setFinishing(false)
        setSaveState('offline')
        if (!auto) window.alert(e.message)
      }
    },
    [answers, cover, finishing, onDone, preview, questions, run.id],
  )

  // the clock
  useEffect(() => {
    if (!deadline) return
    const id = setInterval(() => setNow(Date.now() + skew), 500)
    return () => clearInterval(id)
  }, [deadline, skew])
  useEffect(() => {
    if (left === 0 && !finishing) finish(true)
  }, [left, finishing, finish])

  // leaving the tab is counted (the teacher sees it)
  useEffect(() => {
    if (preview) return
    const on = () => {
      if (document.visibilityState === 'hidden') {
        leaves.current += 1
        flush()
      } else setLeaveNote(true)
    }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [flush, preview])
  useEffect(() => {
    if (!leaveNote) return
    const id = setTimeout(() => setLeaveNote(false), 4200)
    return () => clearTimeout(id)
  }, [leaveNote])
  // an unsaved answer: retry when the network is back; warn before closing the page
  useEffect(() => {
    const online = () => flush()
    const before = (e) => {
      if (Object.keys(dirty.current).length) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('online', online)
    window.addEventListener('beforeunload', before)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('beforeunload', before)
    }
  }, [flush])

  const pick = (k) => {
    if (finishing) return
    const next = { ...answers, [q.id]: k }
    setAnswers(next)
    if (preview) return
    dirty.current[q.id] = k
    try {
      localStorage.setItem(localKey(run.id), JSON.stringify(next))
    } catch {
      /* full storage: the server copy is enough */
    }
    setSaveState('saving')
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SAVE_DELAY)
  }
  const goTo = (n) => {
    setI(Math.max(0, Math.min(questions.length - 1, n)))
    setGrid(false)
  }

  // keys: the option's letter (A–F, or the test's own letters) or 1–6 pick, ← → move
  useEffect(() => {
    const on = (e) => {
      if (confirm || e.target.closest?.('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toUpperCase()
      const own = (LETTER_STYLES[cover.letters] ?? LETTERS).map((l) => l.toUpperCase()).indexOf(k)
      const idx = own >= 0 ? own : LETTERS.indexOf(k) >= 0 ? LETTERS.indexOf(k) : /^[1-6]$/.test(e.key) ? Number(e.key) - 1 : -1
      if (idx >= 0 && idx < q.o.length) pick(q.o[idx].k)
      else if (e.key === 'ArrowRight') goTo(i + 1)
      else if (e.key === 'ArrowLeft') goTo(i - 1)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  const urgent = left != null && left <= 60
  const soon = left != null && left <= 300

  return (
    <div className="tq-run">
      <header className="tq-bar">
        <div className="tq-bar-title">
          <b>{cover.title}</b>
          <small>
            {preview ? t('tq.previewMode') : `${run.lastName} ${run.firstName}`}
            {!preview && (
              <span className={`tq-save ${saveState}`}>
                {saveState === 'saving' ? <CloudArrowUp size={13} weight="bold" /> : saveState === 'offline' ? <Warning size={13} weight="fill" /> : <CloudCheck size={13} weight="fill" />}
                {t(`tq.save.${saveState}`)}
              </span>
            )}
          </small>
        </div>
        {left != null && (
          <div className={`tq-timer ${urgent ? 'urgent' : soon ? 'soon' : ''}`} role="timer" aria-live={urgent ? 'assertive' : 'off'}>
            <Timer size={17} weight="fill" />
            <b>{clock(left)}</b>
          </div>
        )}
        <button type="button" className="tq-btn primary sm" onClick={() => setConfirm(true)} disabled={finishing}>
          <Check size={15} weight="bold" /> <span className="tq-hide-xs">{t('tq.finish')}</span>
        </button>
      </header>
      <div className="tq-progress" aria-hidden="true">
        <i style={{ width: `${(answered / questions.length) * 100}%` }} />
      </div>

      <div className="tq-stage">
        <main className="tq-main">
          <div className="tq-qhead">
            <span className="tq-qcount">{t('tq.qOf', { n: i + 1, total: questions.length })}</span>
            <button type="button" className={`tq-flag ${flags.has(q.id) ? 'on' : ''}`} onClick={() => setFlags((f) => (f.has(q.id) ? (f.delete(q.id), new Set(f)) : new Set(f.add(q.id))))}>
              <Flag size={15} weight={flags.has(q.id) ? 'fill' : 'bold'} /> {t('tq.flag')}
            </button>
          </div>
          <div className="tq-question" key={q.id}>
            <h2>{q.q}</h2>
            <div className="tq-options" role="radiogroup">
              {q.o.map((o, idx) => {
                const on = answers[q.id] === o.k
                return (
                  <button key={o.k} type="button" role="radio" aria-checked={on} className={`tq-option ${on ? 'on' : ''}`} onClick={() => pick(o.k)} style={{ '--d': `${idx * 45}ms` }}>
                    <span className="tq-letter">{letterOf(cover.letters, idx)}</span>
                    <span className="tq-otext">{o.x}</span>
                    <span className="tq-check">
                      <Check size={14} weight="bold" />
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="tq-nav">
            <button type="button" className="tq-btn ghost" onClick={() => goTo(i - 1)} disabled={i === 0}>
              <ArrowLeft size={16} weight="bold" /> <span className="tq-hide-xs">{t('tq.prev')}</span>
            </button>
            <button type="button" className="tq-btn ghost tq-grid-btn" onClick={() => setGrid(true)}>
              <SquaresFour size={16} weight="bold" /> {answered}/{questions.length}
            </button>
            {i < questions.length - 1 ? (
              <button type="button" className="tq-btn dark" onClick={() => goTo(i + 1)}>
                <span className="tq-hide-xs">{t('tq.next')}</span> <ArrowRight size={16} weight="bold" />
              </button>
            ) : (
              <button type="button" className="tq-btn primary" onClick={() => setConfirm(true)}>
                {t('tq.finish')} <Check size={16} weight="bold" />
              </button>
            )}
          </div>
          <p className="tq-keys">{t('tq.keys', { l: `${letterOf(cover.letters, 0)}–${letterOf(cover.letters, Math.max(1, (cover.options || 4) - 1))}` })}</p>
        </main>

        <aside className={`tq-side ${grid ? 'open' : ''}`} onClick={() => setGrid(false)}>
          <div className="tq-side-card" onClick={(e) => e.stopPropagation()}>
            <div className="tq-side-head">
              <b>{t('tq.map')}</b>
              <button type="button" className="tq-x sm" onClick={() => setGrid(false)} aria-label={t('qz.closeBtn')}>
                <X size={16} weight="bold" />
              </button>
            </div>
            <div className="tq-cells">
              {questions.map((x, n) => (
                <button key={x.id} type="button" className={`tq-cell ${answers[x.id] != null ? 'done' : ''} ${n === i ? 'cur' : ''} ${flags.has(x.id) ? 'flag' : ''}`} onClick={() => goTo(n)}>
                  {n + 1}
                </button>
              ))}
            </div>
            <div className="tq-legend">
              <span>
                <i className="done" /> {t('tq.legend.done')}
              </span>
              <span>
                <i /> {t('tq.legend.empty')}
              </span>
              <span>
                <i className="flag" /> {t('tq.legend.flag')}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {leaveNote && (
        <div className="tq-toast warn" role="alert">
          <Warning size={17} weight="fill" /> {t('tq.leftNote')}
        </div>
      )}

      {confirm && (
        <div className="tq-modal-back" onClick={() => setConfirm(false)}>
          <div className="tq-modal" onClick={(e) => e.stopPropagation()}>
            <span className="tq-modal-icon">
              <Check size={26} weight="bold" />
            </span>
            <h2>{t('tq.confirm.title')}</h2>
            <p>{answered < questions.length ? t('tq.confirm.left', { n: questions.length - answered }) : t('tq.confirm.all')}</p>
            <div className="tq-modal-row">
              <button type="button" className="tq-btn ghost" onClick={() => setConfirm(false)}>
                {t('tq.confirm.back')}
              </button>
              <button type="button" className="tq-btn primary" onClick={() => finish(false)} disabled={finishing}>
                {finishing ? t('tq.sending') : t('tq.confirm.ok')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ───────── the end ───────── */

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ l: Math.random() * 100, d: Math.random() * 0.8, r: Math.random() * 360, c: i % 4, s: 0.7 + Math.random() * 0.6 })), [])
  return (
    <div className="tq-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} className={`c${b.c}`} style={{ left: `${b.l}%`, animationDelay: `${b.d}s`, transform: `rotate(${b.r}deg) scale(${b.s})` }} />
      ))}
    </div>
  )
}

function Result({ cover, result, auto, onRestartPreview }) {
  const shown = result.reveal !== 'none'
  const pct = result.percent ?? 0
  return (
    <div className="tq-result">
      <div className="tq-result-card">
        {shown && result.grade >= 4 && <Confetti />}
        {auto && (
          <p className="tq-auto">
            <Timer size={15} weight="fill" /> {t('tq.timeUp')}
          </p>
        )}
        {shown ? (
          <>
            <div className={`tq-ring g${result.grade}`} style={{ '--p': pct }}>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="52" />
                <circle cx="60" cy="60" r="52" className="on" />
              </svg>
              <div>
                <b>{pct}%</b>
                <small>{t('tq.res.score')}</small>
              </div>
            </div>
            <h1>{t(`tq.res.head.${result.grade}`)}</h1>
            <div className="tq-res-facts">
              <div>
                <b>
                  {formatNumber(result.score)}
                  <small>/{result.maxScore}</small>
                </b>
                <span>{t('tq.res.points')}</span>
              </div>
              <div>
                <b>
                  {result.correct}
                  <small>/{result.total}</small>
                </b>
                <span>{t('tq.res.correct')}</span>
              </div>
              <div>
                <Grade grade={result.grade} big />
              </div>
            </div>
          </>
        ) : (
          <>
            <span className="tq-done-icon">
              <CheckCircle size={54} weight="fill" />
            </span>
            <h1>{t('tq.res.sent')}</h1>
            <p className="tq-muted">{t('tq.res.sentSub')}</p>
          </>
        )}
        <p className="tq-res-test">{cover.title}</p>
        {result.preview && (
          <button type="button" className="tq-btn ghost" onClick={onRestartPreview}>
            <ArrowCounterClockwise size={16} weight="bold" /> {t('tq.previewAgain')}
          </button>
        )}
      </div>

      {result.review && (
        <div className="tq-review">
          <h2>{t('tq.review')}</h2>
          {result.review.map((x, n) => {
            const ok = x.picked === x.a
            return (
              <div key={x.id} className={`tq-rv ${x.picked == null ? 'skip' : ok ? 'ok' : 'bad'}`}>
                <div className="tq-rv-head">
                  <span>{n + 1}</span>
                  {x.picked == null ? <Info size={18} weight="fill" /> : ok ? <CheckCircle size={18} weight="fill" /> : <XCircle size={18} weight="fill" />}
                  <p>{x.q}</p>
                </div>
                <div className="tq-rv-opts">
                  {x.o.map((o, idx) => (
                    <span key={o.k} className={`${o.k === x.a ? 'right' : ''} ${o.k === x.picked && !ok ? 'wrong' : ''}`}>
                      <i>{letterOf(cover.letters, idx)}</i>
                      {o.x}
                    </span>
                  ))}
                </div>
                {x.e && <p className="tq-rv-e">{x.e}</p>}
              </div>
            )
          })}
        </div>
      )}

      <a className="tq-promo" href="/">
        <Sparkle size={18} weight="fill" />
        <span>
          <b>{t('tq.promo.title')}</b>
          <small>{t('tq.promo.sub')}</small>
        </span>
        <ArrowRight size={16} weight="bold" />
      </a>
    </div>
  )
}

/* ───────── the page ───────── */

export default function TakeQuiz({ code }) {
  const [s, setS] = useState({ step: 'loading' })
  const load = useCallback(() => {
    quizCover(code).then(
      ({ me, cover }) => {
        applySeo({ title: `${cover.title || 'Test'} · QalamAI`, path: null, robots: NOINDEX })
        if (cover.result) setS({ step: 'result', me, cover, result: cover.result })
        else if (cover.run) setS({ step: 'run', me, cover, run: cover.run })
        else setS({ step: 'cover', me, cover })
      },
      (e) => setS({ step: 'error', gone: e.status === 404 || e.status === 400, msg: e.message }),
    )
  }, [code])
  useEffect(() => {
    applySeo({ title: 'QalamAI', path: null, robots: NOINDEX })
    load()
  }, [load])

  const startPreview = () => {
    const p = s.cover.preview
    // like a student's run: a bank gives a random part, the order shuffled when the test shuffles
    const mix = (arr) => [...arr].sort(() => Math.random() - 0.5)
    const part = p.pick && p.pick < p.questions.length ? new Set(mix(p.questions).slice(0, p.pick).map((q) => q.id)) : null
    const chosen = part ? p.questions.filter((q) => part.has(q.id)) : p.questions
    const list = p.shuffle ? mix(chosen) : chosen
    const run = {
      id: 'preview',
      questions: list.map((q) => ({ id: q.id, q: q.q, o: (p.shuffle ? mix(q.o.map((x, k) => ({ k, x }))) : q.o.map((x, k) => ({ k, x }))) })),
      answers: {},
      deadlineAt: s.cover.timeLimit ? new Date(Date.now() + s.cover.timeLimit * 60_000).toISOString() : null,
      now: new Date().toISOString(),
    }
    setS({ ...s, step: 'run', run, preview: p })
  }

  return (
    <div className={`tq ${s.step === 'run' ? 'is-run' : ''}`}>
      {s.step !== 'run' && (
        <header className="tq-top">
          <a href="/" aria-label="QalamAI">
            <Wordmark size={20} />
          </a>
        </header>
      )}
      {s.step === 'loading' && (
        <div className="tq-loading" role="status" aria-busy="true">
          <i />
        </div>
      )}
      {s.step === 'error' && (
        <div className="tq-cover">
          <div className="tq-cover-card center">
            <span className="tq-modal-icon">
              <Exam size={26} weight="duotone" />
            </span>
            <h1>{s.gone ? t('tq.gone') : t('tq.netErr')}</h1>
            <p className="tq-muted">{s.gone ? t('tq.goneSub') : s.msg}</p>
            {!s.gone && (
              <button type="button" className="tq-btn primary" onClick={load}>
                {t('tq.retry')}
              </button>
            )}
          </div>
        </div>
      )}
      {s.step === 'cover' && (
        <Cover
          cover={s.cover}
          me={s.me}
          onPreview={startPreview}
          onBegin={async (who) => {
            const run = await startQuiz(code, who)
            setS({ ...s, step: 'run', run })
          }}
        />
      )}
      {s.step === 'run' && <Run cover={s.cover} run={s.run} preview={s.preview} onDone={(result, auto) => setS({ ...s, step: 'result', result, auto })} />}
      {s.step === 'result' && <Result cover={s.cover} result={s.result} auto={s.auto} onRestartPreview={startPreview} />}
    </div>
  )
}
