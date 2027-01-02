// The AI is writing a test: the same full screen as for slides and documents (home/generate.css), with what
// is really happening — the steps follow the server's stream, every question appears as it is written, and
// the map, the difficulty and the answer key fill up from those questions.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Clock, Info, X } from '@phosphor-icons/react'
import { QalamNib } from '../components/ui.jsx'
import { formatNumber, t } from '../i18n/index.js'
import { LETTERS } from '../../shared/quiz.js'
import { clock, spent } from './parts.jsx'
import '../home/generate.css'
import './quiz.css'

const STEPS = ['read', 'write', 'check', 'save']
const LEVELS = ['easy', 'medium', 'hard']

/** The text comes in word by word (CSS only, so a burst of questions costs nothing). */
const Words = ({ text }) => text.split(' ').map((w, i) => <span key={i} style={{ '--w': Math.min(i, 40) }}>{w} </span>)

/**
 * `job`: { list, count, phase: 'read' | 'write' | 'more' | 'save', done, paid }. `words`: of the source file.
 * `onCancel` is asked for twice: a slip must not throw the work away.
 */
export default function QuizProgress({ job, title, options, words = 0, onCancel }) {
  const { list, count, phase, done } = job
  const n = list.length
  const [now, setNow] = useState(0)
  const [asking, setAsking] = useState(false)
  const t0 = useRef(performance.now())
  const firstAt = useRef(null)
  const box = useRef(null)
  const map = useRef(null)
  const follow = useRef(true) // false once the teacher scrolled up to read
  if (n && firstAt.current === null) firstAt.current = performance.now() - t0.current

  useEffect(() => {
    if (done) return
    const id = setInterval(() => setNow(performance.now() - t0.current), 400)
    return () => clearInterval(id)
  }, [done])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => (document.body.style.overflow = prev)
  }, [])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !done && setAsking((v) => !v)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [done])

  useEffect(() => {
    // the newest question at the top, the one being written under it
    const el = box.current
    const last = el?.children[n - 1]
    if (last && follow.current) el.scrollTo({ top: last.offsetTop - el.offsetTop - 2, behavior: 'smooth' })
    // the map of a long test follows too
    const dot = map.current?.children[n]
    if (dot) map.current.scrollTo({ top: dot.offsetTop - map.current.offsetTop - 31 })
  }, [n])
  const moved = () => {
    const el = box.current
    follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160
  }
  const jump = (i) => {
    const el = box.current?.children[i]
    if (!el) return
    follow.current = i === n - 1
    box.current.scrollTo({ top: el.offsetTop - box.current.offsetTop - 8, behavior: 'smooth' })
  }

  const step = done ? 4 : phase === 'save' ? 3 : phase === 'more' ? 2 : n || phase === 'write' ? 1 : 0
  const pct = done ? 100 : step === 3 ? 97 : n ? Math.round(10 + (85 * n) / count) : Math.round(9 * (1 - Math.exp(-now / 9000)))
  // the pace of the questions so far tells how long the rest takes
  const left = n >= 3 && n < count && !done ? Math.ceil((((now - firstAt.current) / (n - 1)) * (count - n)) / 5000) * 5 : 0
  const levels = LEVELS.map((d) => list.filter((q) => q.d === d).length)
  const keys = Array.from({ length: options }, (_, k) => list.filter((q) => q.a === k).length)
  const most = Math.max(1, ...keys)

  const detail = {
    read: words ? t('qz.gen.readFile', { n: formatNumber(words) }) : t('qz.gen.readTopic'),
    write: t('qz.gen.writeN', { n, total: count }),
    check: step === 2 ? t('qz.gen.more', { n: count - n }) : t('qz.gen.checkN', { n }),
    save: done ? t('qz.gen.opening') : t('qz.gen.saving'),
  }

  return createPortal(
    <div className={`gn qp ${done ? 'is-done' : ''}`} role="dialog" aria-modal="true" aria-label={t('qz.live.title')}>
      <div className="gn-bg" aria-hidden="true">
        <span className="gn-aurora a1" />
        <span className="gn-aurora a2" />
        <span className="gn-grid" />
      </div>
      <div className="gn-card">
        <header className="gn-head">
          <span className={`gn-orb ${done ? 'ok' : ''}`} aria-hidden="true">
            <span className="gn-orb-ring" />
            {done ? <Check size={26} weight="bold" /> : <QalamNib height={30} />}
          </span>
          <div className="gn-head-text">
            <small>{done ? t('qz.live.done') : step === 0 ? t('qz.gen.read') : t('qz.live.title')}</small>
            <h2>{title}</h2>
          </div>
          <span className="gn-pct">
            {pct}
            <i>%</i>
          </span>
        </header>
        <div className="gn-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ width: `${pct}%` }} />
        </div>

        <div className="gn-body">
          <div className="gn-left">
            <ol className="gn-steps">
              {STEPS.map((s, i) => {
                const state = i < step ? 'ok' : i === step ? 'on' : 'wait'
                return (
                  <li key={s} className={state}>
                    <span className="gn-step-ic">{state === 'ok' ? <Check size={12} weight="bold" /> : <i />}</span>
                    <div>
                      <b>{t(`qz.gen.${s}`)}</b>
                      {(state !== 'wait' || (s === 'check' && n > 0)) && <small>{detail[s]}</small>}
                    </div>
                  </li>
                )
              })}
            </ol>

            <div className="qp-facts">
              <div className="gn-outline-head">{t('qz.level')}</div>
              <div className="qp-mix" aria-hidden="true">
                {levels.map((x, i) => (
                  <i key={i} className={LEVELS[i]} style={{ flexGrow: x }} />
                ))}
              </div>
              <div className="qp-legend">
                {levels.map((x, i) => (
                  <span key={i} className={LEVELS[i]}>
                    {t(`qz.level.${LEVELS[i]}`)} <b>{x}</b>
                  </span>
                ))}
              </div>
              <div className="gn-outline-head">{t('qz.gen.keys')}</div>
              <div className="qp-keys">
                {keys.map((x, k) => (
                  <span key={k}>
                    <i>
                      <em style={{ transform: `scaleY(${x / most})` }} />
                    </i>
                    <b>{LETTERS[k]}</b>
                    <small>{x}</small>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="gn-stage qp-stage">
            <div className="qp-map" ref={map}>
              {Array.from({ length: count }, (_, i) => (
                <button key={i} type="button" className={i < n ? 'ok' : i === n && !done && step > 0 ? 'on' : ''} disabled={i >= n} onClick={() => jump(i)} aria-label={t('qz.gen.goto', { n: i + 1 })}>
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="qp-list" ref={box} onWheel={() => requestAnimationFrame(moved)} onTouchMove={moved}>
              {list.map((q, i) => (
                <article key={i} className="qp-q">
                  <header>
                    <span className="qz-live-n">{i + 1}</span>
                    <span className={`qp-level ${q.d}`}>{t(`qz.level.${q.d}`)}</span>
                    <span className="qp-checked">
                      <Check size={11} weight="bold" /> {t('qz.gen.keyOk')}
                    </span>
                  </header>
                  <p>
                    <Words text={q.q} />
                  </p>
                  <div className="qz-live-opts">
                    {q.o.map((o, k) => (
                      <span key={k} className={k === q.a ? 'ok' : ''} style={{ '--k': k }}>
                        <i>{LETTERS[k]}</i>
                        {o}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
              {!done && step < 3 && n < count && (
                <article className="qp-q next" aria-hidden="true">
                  <header>
                    <span className="qz-live-n">{n + 1}</span>
                    <span className="qp-pen">
                      <QalamNib height={16} />
                    </span>
                  </header>
                  <p className="qz-shimmer" />
                  <p className="qz-shimmer short" />
                  <div className="qz-live-opts">
                    {Array.from({ length: options }, (_, k) => (
                      <span key={k}>
                        <i>{LETTERS[k]}</i>
                        <em className="qz-shimmer" />
                      </span>
                    ))}
                  </div>
                </article>
              )}
            </div>
          </div>
        </div>

        <footer className="gn-foot">
          {asking && !done ? (
            <>
              <span className="gn-note" role="alert">
                <Info size={14} weight="bold" /> {t(job.paid ? 'qz.gen.stopPaid' : 'qz.gen.stop')}
              </span>
              <button type="button" className="gn-cancel" onClick={onCancel}>
                {t('qz.gen.stopYes')}
              </button>
              <button type="button" className="gn-skip" autoFocus onClick={() => setAsking(false)}>
                {t('qz.gen.stopNo')}
              </button>
            </>
          ) : (
            <>
              <span className="gn-note muted qp-time">
                <Clock size={14} weight="bold" /> {clock(now / 1000)}
                {left > 0 && <b>· {t('qz.gen.left', { t: spent(left) })}</b>}
                {left === 0 && !done && <span>· {t('qz.gen.keep')}</span>}
              </span>
              {done ? (
                <span className="gn-opening">{t('qz.gen.opening')}</span>
              ) : (
                <button type="button" className="gn-cancel" onClick={() => setAsking(true)}>
                  <X size={13} weight="bold" /> {t('qz.cancel')}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  )
}
