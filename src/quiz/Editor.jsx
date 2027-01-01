// «Test yaratiş» → the teacher types the test by hand: each question with 2–6 options of its own,
// the right one marked by its letter, difficulty, an optional explanation. Keyboard first (Enter →
// next option, Ctrl+Enter → next question), a ready test pasted or read from a file (shared/quizImport.js,
// ./importFile.js), a map of the questions with what is left to fix, and a draft kept in the browser
// until it is saved.
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check, Plus, Trash, CaretUp, CaretDown, Copy, X, FloppyDisk, ClipboardText, FileArrowUp, Warning, CheckCircle, Info, Keyboard, ArrowCounterClockwise, MagicWand,
} from '@phosphor-icons/react'
import { formatNumber, t } from '../i18n/index.js'
import { useNoReload } from '../lib/reloadGuard.js'
import { OPTION_MAX, QUESTION_MAX, QUIZ_MANUAL_MAX, QUIZ_OPT_MAX, QUIZ_OPT_MIN, letterOf, questionProblem } from '../../shared/quiz.js'
import { parseQuizText } from '../../shared/quizImport.js'
import { updateQuiz } from './api.js'
import { IMPORT_ACCEPT, readQuizFile } from './importFile.js'

const DRAFT = (id) => `qalamai.qz.draft.${id}`
const LEVELS = ['easy', 'medium', 'hard']
let seq = 0
const key = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`
const withKey = (q) => ({ ...q, _k: q._k ?? key(), e: q.e ?? '', d: q.d ?? 'medium' })
const blank = (options) => withKey({ q: '', o: Array(options).fill(''), a: -1, e: '', d: 'medium' })
const strip = (list) => list.map(({ _k, id, q, o, a, e, d }) => ({ ...(id ? { id } : {}), q: q.trim(), o: o.map((x) => x.trim()), a, e: (e ?? '').trim(), d }))
/** Blank options are left out on save (the right one moves with its option); not when the right one is blank. */
const compact = (q) => {
  const keep = q.o.map((x, k) => [x, k]).filter(([x]) => String(x).trim())
  if (keep.length === q.o.length || keep.length < QUIZ_OPT_MIN || (q.a >= 0 && !String(q.o[q.a] ?? '').trim())) return q
  return { ...q, o: keep.map(([x]) => x), a: keep.findIndex(([, k]) => k === q.a) }
}
const problemOf = (q) => questionProblem(compact(q))
const same = (a, b) => JSON.stringify(strip(a)) === JSON.stringify(strip(b))

/** A textarea that grows with its text. */
function Grow({ value, onChange, className, ...rest }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return <textarea ref={ref} rows={1} className={className} value={value} onChange={onChange} {...rest} />
}

/** One question. `act` is stable (a ref), so a keystroke re-renders only its own card. */
const Card = memo(function Card({ q, i, total, letters, showErr, act }) {
  const { onChange, onRemove, onMove, onCopy, onNext, onSmartPaste } = bind(act, i)
  const set = (patch) => onChange({ ...q, ...patch })
  const [explain, setExplain] = useState(Boolean(q.e))
  const problem = problemOf(q)
  const optRefs = useRef([])
  const focusOpt = (k) => setTimeout(() => optRefs.current[k]?.focus(), 0)

  const setOpt = (k, v) => set({ o: q.o.map((x, j) => (j === k ? v.slice(0, OPTION_MAX) : x)) })
  const addOpt = () => {
    if (q.o.length >= QUIZ_OPT_MAX) return
    set({ o: [...q.o, ''] })
    focusOpt(q.o.length)
  }
  const removeOpt = (k) => {
    if (q.o.length <= QUIZ_OPT_MIN) return
    const a = q.a === k ? -1 : q.a > k ? q.a - 1 : q.a
    set({ o: q.o.filter((_, j) => j !== k), a })
  }

  function optKey(e, k) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      return onNext()
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (k + 1 < q.o.length) return focusOpt(k + 1)
      if (q.o.length < QUIZ_OPT_MAX && q.o[k].trim()) return addOpt()
      return onNext()
    }
    // a blank option: Backspace removes it and goes back
    if (e.key === 'Backspace' && !q.o[k] && q.o.length > QUIZ_OPT_MIN) {
      e.preventDefault()
      removeOpt(k)
      focusOpt(Math.max(0, k - 1))
    }
    // Alt + the letter's number marks it right
    if (e.altKey && /^[1-6]$/.test(e.key)) {
      e.preventDefault()
      const n = Number(e.key) - 1
      if (n < q.o.length) set({ a: n })
    }
  }

  const bad = showErr && problem
  return (
    <div className={`qz-qc ${bad ? 'bad' : ''} ${!problem ? 'done' : ''}`} data-i={i}>
      <div className="qz-qc-head">
        <span className="qz-qc-num">{i + 1}</span>
        <div className="qz-qc-levels" role="radiogroup" aria-label={t('qz.level')}>
          {LEVELS.map((l) => (
            <button key={l} type="button" className={`d-${l} ${q.d === l ? 'on' : ''}`} onClick={() => set({ d: l })} aria-pressed={q.d === l}>
              {t(`qz.level.${l}`)}
            </button>
          ))}
        </div>
        <span className="qz-grow" />
        <div className="qz-qc-tools">
          <button type="button" className="qz-icon-btn" onClick={() => onMove(-1)} disabled={i === 0} aria-label={t('qz.up')} title={t('qz.up')}>
            <CaretUp size={14} weight="bold" />
          </button>
          <button type="button" className="qz-icon-btn" onClick={() => onMove(1)} disabled={i === total - 1} aria-label={t('qz.down')} title={t('qz.down')}>
            <CaretDown size={14} weight="bold" />
          </button>
          <button type="button" className="qz-icon-btn" onClick={onCopy} aria-label={t('qz.ed.copy')} title={t('qz.ed.copy')}>
            <Copy size={14} weight="bold" />
          </button>
          <button type="button" className="qz-icon-btn danger" onClick={onRemove} aria-label={t('qz.remove')} title={t('qz.remove')}>
            <Trash size={14} weight="bold" />
          </button>
        </div>
      </div>

      <Grow
        className="qz-qc-text"
        value={q.q}
        data-q={i}
        maxLength={QUESTION_MAX}
        placeholder={t('qz.qPh')}
        onChange={(e) => set({ q: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            onNext()
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            focusOpt(0)
          }
        }}
        onPaste={(e) => {
          // a whole test pasted into a question: it becomes questions
          const text = e.clipboardData?.getData('text') ?? ''
          if (!/\n/.test(text)) return
          const found = parseQuizText(text).questions
          if (!found.length) return
          e.preventDefault()
          onSmartPaste(found)
        }}
      />

      <div className="qz-qc-opts">
        {q.o.map((o, k) => (
          <div key={k} className={`qz-qc-opt ${q.a === k ? 'right' : ''}`}>
            <button
              type="button"
              className="qz-qc-mark"
              onClick={() => set({ a: q.a === k ? -1 : k })}
              aria-pressed={q.a === k}
              title={q.a === k ? t('qz.ed.isRight') : t('qz.markRight')}
            >
              {q.a === k ? <Check size={14} weight="bold" /> : letterOf(letters, k)}
            </button>
            <input
              ref={(el) => (optRefs.current[k] = el)}
              value={o}
              onChange={(e) => setOpt(k, e.target.value)}
              onKeyDown={(e) => optKey(e, k)}
              placeholder={t('qz.optPh', { l: letterOf(letters, k) })}
              aria-label={t('qz.optPh', { l: letterOf(letters, k) })}
            />
            {q.a === k && <span className="qz-qc-right">{t('qz.ed.right')}</span>}
            <button type="button" className="qz-qc-del" onClick={() => removeOpt(k)} disabled={q.o.length <= QUIZ_OPT_MIN} aria-label={t('qz.ed.removeOpt')} title={t('qz.ed.removeOpt')}>
              <X size={13} weight="bold" />
            </button>
          </div>
        ))}
      </div>

      <div className="qz-qc-foot">
        {q.o.length < QUIZ_OPT_MAX && (
          <button type="button" className="qz-link-btn" onClick={addOpt}>
            <Plus size={13} weight="bold" /> {t('qz.ed.addOpt', { l: letterOf(letters, q.o.length) })}
          </button>
        )}
        {!explain && (
          <button type="button" className="qz-link-btn" onClick={() => setExplain(true)}>
            <Info size={13} weight="bold" /> {t('qz.ed.addExplain')}
          </button>
        )}
        <span className="qz-grow" />
        {problem ? (
          <span className={`qz-qc-state ${bad ? 'bad' : ''}`}>
            <Warning size={13} weight="fill" /> {t(`qz.ed.p.${problem}`)}
          </span>
        ) : (
          <span className="qz-qc-state ok">
            <CheckCircle size={13} weight="fill" /> {t('qz.ed.ready', { l: letterOf(letters, q.a) })}
          </span>
        )}
      </div>
      {explain && (
        <div className="qz-qc-explain">
          <input value={q.e} onChange={(e) => set({ e: e.target.value.slice(0, 600) })} placeholder={t('qz.explainPh')} />
          <button type="button" className="qz-qc-del" onClick={() => (set({ e: '' }), setExplain(false))} aria-label={t('qz.remove')}>
            <X size={13} weight="bold" />
          </button>
        </div>
      )}
    </div>
  )
})

/** The card's handlers, read from the editor's latest render. */
const bind = (act, i) => ({
  onChange: (q) => act.current.update(i, q),
  onRemove: () => act.current.remove(i),
  onMove: (d) => act.current.move(i, d),
  onCopy: () => act.current.copy(i),
  onNext: () => act.current.next(i),
  onSmartPaste: (found) => act.current.smartPaste(i, found),
})

const SAMPLE = () => t('qz.imp.sample')

/** A ready test pasted or read from a file: what was found, before it goes in. */
function ImportDialog({ letters, onClose, onAdd, hasQuestions }) {
  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)
  const fileRef = useRef(null)
  const found = useMemo(() => (text.trim() ? parseQuizText(text) : null), [text])
  const noKey = found?.questions.filter((q) => q.a < 0).length ?? 0

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function pick(f) {
    if (!f) return
    setErr('')
    setReading(true)
    try {
      const got = await readQuizFile(f)
      if (!got.trim()) throw new Error('empty')
      setText(got)
    } catch {
      setErr(t('qz.imp.readErr'))
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="qz-modal" role="dialog" aria-modal="true" aria-label={t('qz.imp.title')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="qz-modal-box qz-imp">
        <header>
          <div>
            <b>{t('qz.imp.title')}</b>
            <small>{t('qz.imp.sub')}</small>
          </div>
          <button type="button" className="qz-icon-btn" onClick={onClose} aria-label={t('qz.ed.closeX')}>
            <X size={16} weight="bold" />
          </button>
        </header>
        <div className="qz-imp-body">
          <div className="qz-imp-left">
            <div
              className={`qz-imp-drop ${drag ? 'drag' : ''}`}
              onDragOver={(e) => (e.preventDefault(), setDrag(true))}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDrag(false)
                pick(e.dataTransfer.files?.[0])
              }}
            >
              <input ref={fileRef} type="file" accept={IMPORT_ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0])} />
              <button type="button" className="qz-btn ghost sm" onClick={() => fileRef.current?.click()} disabled={reading}>
                <FileArrowUp size={15} weight="bold" /> {reading ? t('qz.reading') : t('qz.imp.file')}
              </button>
              <small>{t('qz.imp.fileHint')}</small>
            </div>
            <textarea className="qz-imp-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('qz.imp.ph')} spellCheck={false} />
            <div className="qz-imp-help">
              <button type="button" className="qz-link-btn" onClick={() => setText(SAMPLE())}>
                <MagicWand size={13} weight="bold" /> {t('qz.imp.trySample')}
              </button>
              <details>
                <summary>{t('qz.imp.formats')}</summary>
                <ul>
                  <li>{t('qz.imp.f1')}</li>
                  <li>{t('qz.imp.f2')}</li>
                  <li>{t('qz.imp.f3')}</li>
                  <li>{t('qz.imp.f4')}</li>
                  <li>{t('qz.imp.f5')}</li>
                </ul>
              </details>
            </div>
            {err && <p className="qz-err">{err}</p>}
          </div>
          <div className="qz-imp-right">
            {!found ? (
              <div className="qz-imp-empty">
                <ClipboardText size={30} weight="duotone" />
                <span>{t('qz.imp.wait')}</span>
              </div>
            ) : (
              <>
                <div className="qz-imp-sum">
                  <b>{t('qz.imp.found', { n: found.questions.length })}</b>
                  {found.format === 'hemis' && <span className="qz-tag">HEMIS</span>}
                  {noKey > 0 && (
                    <span className="qz-imp-warn">
                      <Warning size={13} weight="fill" /> {t('qz.imp.noKey', { n: noKey })}
                    </span>
                  )}
                </div>
                <ol className="qz-imp-list">
                  {found.questions.slice(0, 60).map((q, i) => (
                    <li key={i} className={q.a < 0 ? 'nokey' : ''}>
                      <p>{q.q || '—'}</p>
                      <div>
                        {q.o.map((o, k) => (
                          <span key={k} className={k === q.a ? 'ok' : ''}>
                            <i>{letterOf(letters, k)}</i> {o}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ol>
                {found.questions.length > 60 && <small className="qz-hint">{t('qz.imp.more', { n: found.questions.length - 60 })}</small>}
              </>
            )}
          </div>
        </div>
        <footer>
          <span className="qz-hint">{noKey > 0 ? t('qz.imp.noKeyHint') : ''}</span>
          <span className="qz-grow" />
          {hasQuestions && (
            <button type="button" className="qz-btn ghost" disabled={!found?.questions.length} onClick={() => onAdd(found.questions, true)}>
              {t('qz.imp.replace')}
            </button>
          )}
          <button type="button" className="qz-btn primary" disabled={!found?.questions.length} onClick={() => onAdd(found.questions, false)}>
            <Plus size={15} weight="bold" /> {t('qz.imp.add', { n: found?.questions.length ?? 0 })}
          </button>
        </footer>
      </div>
    </div>
  )
}

/**
 * The editor. `quiz.questions` are the saved ones; `start` = 'import' opens the import at once.
 * onSaved(quiz) after a save, onClose() to leave without one.
 */
export default function Editor({ quiz, start, onSaved, onClose, notify }) {
  const saved = useMemo(() => quiz.questions.map(withKey), [quiz.id])
  const [list, setList] = useState(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT(quiz.id)) ?? 'null')
      if (d?.list?.length) return d.list.map(withKey)
    } catch {
      /* a broken draft */
    }
    return saved.length ? saved : [blank(quiz.options)]
  })
  const [restored] = useState(() => Boolean(localStorage.getItem(DRAFT(quiz.id))))
  const [showRestored, setShowRestored] = useState(restored)
  const [showErr, setShowErr] = useState(false)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(start === 'import')
  const [help, setHelp] = useState(false)
  const act = useRef({})
  const letters = quiz.letters ?? 'latin'
  const dirty = !same(list, saved)
  useNoReload(dirty)

  // the draft stays in this browser until it is saved or dropped
  useEffect(() => {
    const id = setTimeout(() => {
      if (dirty) localStorage.setItem(DRAFT(quiz.id), JSON.stringify({ list: strip(list), at: Date.now() }))
      else localStorage.removeItem(DRAFT(quiz.id))
    }, 400)
    return () => clearTimeout(id)
  }, [list, dirty, quiz.id])
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const problems = list.map(problemOf)
  const todo = problems.filter(Boolean).length
  const counts = list.reduce((m, q) => ({ ...m, [q.d]: (m[q.d] ?? 0) + 1 }), {})

  const focusQuestion = (i) =>
    setTimeout(() => {
      const el = document.querySelector(`.qz-qc[data-i="${i}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.querySelector('textarea')?.focus({ preventScroll: true })
    }, 30)

  const update = (i, q) => setList((l) => l.map((x, j) => (j === i ? q : x)))
  const insertAfter = (i, items) => setList((l) => [...l.slice(0, i + 1), ...items, ...l.slice(i + 1)])
  function next(i) {
    if (list.length >= QUIZ_MANUAL_MAX) return notify?.(t('qz.ed.max', { n: QUIZ_MANUAL_MAX }))
    const opts = list[i]?.o.length ?? quiz.options
    insertAfter(i, [blank(opts)])
    setTimeout(() => {
      const el = document.querySelector(`.qz-qc[data-i="${i + 1}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.querySelector('textarea')?.focus({ preventScroll: true })
    }, 40)
  }
  function move(i, d) {
    setList((l) => {
      const n = [...l]
      ;[n[i], n[i + d]] = [n[i + d], n[i]]
      return n
    })
  }
  function remove(i) {
    const q = list[i]
    const empty = !q.q.trim() && q.o.every((x) => !x.trim())
    if (!empty && !window.confirm(t('qz.ed.removeConfirm', { n: i + 1 }))) return
    setList((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [blank(quiz.options)]))
  }
  function addFound(found, replace) {
    const items = found.map((q) => withKey({ ...q, _k: undefined }))
    const room = QUIZ_MANUAL_MAX - (replace ? 0 : list.filter((q) => q.q.trim() || q.o.some((x) => x.trim())).length)
    const take = items.slice(0, Math.max(0, room))
    setList((l) => {
      const kept = replace ? [] : l.filter((q) => q.q.trim() || q.o.some((x) => x.trim()))
      return [...kept, ...take]
    })
    setImporting(false)
    notify?.(t('qz.imp.added', { n: take.length }))
    if (take.some((q) => q.a < 0)) setShowErr(true)
  }
  function smartPaste(i, found) {
    const cur = list[i]
    const empty = !cur.q.trim() && cur.o.every((x) => !x.trim())
    const items = found.map((q) => withKey({ ...q, _k: undefined }))
    setList((l) => [...l.slice(0, empty ? i : i + 1), ...items, ...l.slice(i + 1)])
    notify?.(t('qz.imp.added', { n: items.length }))
  }

  act.current = { update, remove, move, next, smartPaste, copy: (i) => insertAfter(i, [withKey({ ...list[i], id: undefined, _k: undefined })]) }

  async function save() {
    // questions left completely blank are dropped; the rest must be whole
    const filled = list.filter((q) => q.q.trim() || q.o.some((x) => x.trim()))
    const kept = (filled.length ? filled : list.slice(0, 1)).map(compact)
    const bad = kept.findIndex((q) => questionProblem(q))
    if (bad >= 0) {
      setShowErr(true)
      setList(kept)
      notify?.(t('qz.ed.fix', { n: bad + 1, what: t(`qz.ed.p.${questionProblem(kept[bad])}`) }))
      return setTimeout(() => {
        const el = document.querySelector(`.qz-qc[data-i="${bad}"]`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 40)
    }
    setSaving(true)
    try {
      const out = await updateQuiz(quiz.id, { questions: strip(kept) })
      localStorage.removeItem(DRAFT(quiz.id))
      notify?.(t('qz.saved'))
      onSaved(out)
    } catch (e) {
      notify?.(e.message)
    } finally {
      setSaving(false)
    }
  }
  function cancel() {
    if (dirty && !window.confirm(t('qz.ed.leaveConfirm'))) return
    localStorage.removeItem(DRAFT(quiz.id))
    onClose()
  }
  // Ctrl/Cmd+S saves
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="qz-ed">
      <div className="qz-ed-bar">
        <div className="qz-ed-count">
          <b>{t('qz.nQuestions', { n: formatNumber(list.length) })}</b>
          {todo ? (
            <span className="warn">
              <Warning size={13} weight="fill" /> {t('qz.ed.todo', { n: todo })}
            </span>
          ) : (
            <span className="ok">
              <CheckCircle size={13} weight="fill" /> {t('qz.ed.allReady')}
            </span>
          )}
          {dirty && <span className="qz-ed-draft">{t('qz.ed.draft')}</span>}
        </div>
        <span className="qz-grow" />
        <button type="button" className="qz-btn ghost sm" onClick={() => setImporting(true)}>
          <ClipboardText size={15} weight="bold" /> {t('qz.ed.import')}
        </button>
        <button type="button" className="qz-btn ghost sm" onClick={cancel}>
          {t('qz.cancel')}
        </button>
        <button type="button" className="qz-btn primary sm" onClick={save} disabled={saving}>
          <FloppyDisk size={15} weight="bold" /> {saving ? t('qz.ed.saving') : t('qz.save')}
        </button>
      </div>

      {showRestored && (
        <div className="qz-ed-note">
          <ArrowCounterClockwise size={15} weight="bold" />
          <span>{t('qz.ed.restored')}</span>
          <span className="qz-grow" />
          <button
            type="button"
            className="qz-link-btn"
            onClick={() => {
              localStorage.removeItem(DRAFT(quiz.id))
              setList(saved.length ? saved : [blank(quiz.options)])
              setShowRestored(false)
            }}
          >
            {t('qz.ed.dropDraft')}
          </button>
          <button type="button" className="qz-icon-btn" onClick={() => setShowRestored(false)} aria-label={t('qz.ed.closeX')}>
            <X size={13} weight="bold" />
          </button>
        </div>
      )}

      <div className="qz-ed-body">
        <div className="qz-ed-list">
          {list.map((q, i) => (
            <Card key={q._k} q={q} i={i} total={list.length} letters={letters} showErr={showErr} act={act} />
          ))}
          <div className="qz-ed-add">
            <button type="button" className="qz-add" onClick={() => next(list.length - 1)}>
              <Plus size={16} weight="bold" /> {t('qz.addQuestion')}
            </button>
            <button type="button" className="qz-add alt" onClick={() => setImporting(true)}>
              <ClipboardText size={16} weight="bold" /> {t('qz.ed.importMany')}
            </button>
          </div>
        </div>

        <aside className="qz-ed-side">
          <div className="qz-panel">
            <div className="qz-panel-head">
              <b>{t('qz.ed.map')}</b>
            </div>
            <div className="qz-ed-map">
              {list.map((q, i) => (
                <button key={q._k} type="button" className={problems[i] ? (showErr ? 'bad' : 'todo') : 'ok'} onClick={() => focusQuestion(i)} title={problems[i] ? t(`qz.ed.p.${problems[i]}`) : ''}>
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="qz-ed-levels">
              {LEVELS.map((l) => (
                <span key={l} className={`d-${l}`}>
                  <i /> {t(`qz.level.${l}`)} <b>{counts[l] ?? 0}</b>
                </span>
              ))}
            </div>
          </div>
          <div className="qz-panel">
            <button type="button" className="qz-panel-head qz-ed-helphead" onClick={() => setHelp(!help)} aria-expanded={help}>
              <Keyboard size={16} weight="duotone" /> <b>{t('qz.ed.keys')}</b>
              <span className="qz-grow" />
              {help ? <CaretUp size={13} weight="bold" /> : <CaretDown size={13} weight="bold" />}
            </button>
            {help && (
              <ul className="qz-ed-keys">
                <li>
                  <kbd>Enter</kbd> {t('qz.ed.k.enter')}
                </li>
                <li>
                  <kbd>Ctrl</kbd>+<kbd>Enter</kbd> {t('qz.ed.k.next')}
                </li>
                <li>
                  <kbd>Alt</kbd>+<kbd>1…6</kbd> {t('qz.ed.k.mark')}
                </li>
                <li>
                  <kbd>Ctrl</kbd>+<kbd>S</kbd> {t('qz.ed.k.save')}
                </li>
                <li>{t('qz.ed.k.paste')}</li>
              </ul>
            )}
          </div>
        </aside>
      </div>

      {importing && <ImportDialog letters={letters} hasQuestions={list.some((q) => q.q.trim())} onClose={() => setImporting(false)} onAdd={addFound} />}
    </div>
  )
}

