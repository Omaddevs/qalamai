// «Test yaratiş»: a teacher writes a test with the AI (from a topic or a file), checks it, publishes
// a link, and watches who scored what. The first AI test of an account is free; the rest cost coins
// (shared/quiz.js quizPrice). The key is kept on the server; students open qalamai.uz/t/<code>.
import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle, Gift } from '@phosphor-icons/react'
import { formatNumber, t } from '../i18n/index.js'
import { QUIZ_FREE_MAX } from '../../shared/quiz.js'
import { myQuizzes } from './api.js'
import Composer from './Composer.jsx'
import QuizDetail from './QuizDetail.jsx'
import { StatusChip } from './parts.jsx'
import './quiz.css'

const OPEN_KEY = 'qalamai.qz.open'

function QuizCard({ q, onOpen }) {
  return (
    <button type="button" className="qz-card" onClick={() => onOpen(q.id)}>
      <div className="qz-card-top">
        <StatusChip status={q.status} />
        {q.free && <span className="qz-tag">{t('qz.freeTag')}</span>}
        <ArrowRight className="qz-card-go" size={17} weight="bold" />
      </div>
      <b className="qz-card-title">{q.title || t('qz.untitled')}</b>
      <span className="qz-card-sub">{[q.subject, t('qz.nQuestions', { n: q.count }), q.timeLimit > 0 && t('qz.min', { n: q.timeLimit })].filter(Boolean).join(' · ')}</span>
      <div className="qz-card-nums">
        <span>
          <b>{formatNumber(q.finished)}</b>
          <small>{t('qz.kpi.finished')}</small>
        </span>
        <span>
          <b>{q.avg != null ? `${q.avg}%` : '—'}</b>
          <small>{t('qz.kpi.avg')}</small>
        </span>
        {q.started > q.finished && <em>{t('qz.kpi.active', { n: q.started - q.finished })}</em>}
      </div>
      <i className="qz-card-bar" aria-hidden="true">
        <i style={{ width: `${q.avg ?? 0}%` }} />
      </i>
    </button>
  )
}

export default function QuizView({ notify }) {
  const [openId, setOpenId] = useState(() => sessionStorage.getItem(OPEN_KEY))
  const [start, setStart] = useState(null) // 'write' | 'import': a new hand-made test opens in its editor
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')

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

  if (openId) return <QuizDetail key={openId} id={openId} start={start} onBack={() => (setStart(null), setOpenId(null))} notify={notify} />

  const list = data?.quizzes ?? []
  const free = data?.free ?? false
  const kinds = ['open', 'draft', 'closed'].filter((k) => list.some((q) => q.status === k))
  const shownKind = kinds.includes(filter) ? filter : 'all'
  const stats = list.reduce((a, q) => ({ tests: a.tests + 1, students: a.students + q.finished }), { tests: 0, students: 0 })

  return (
    <div className="qz">
      <header className="qz-top">
        <div>
          <h1>
            {t('qz.title1')} {t('qz.title2')}
          </h1>
          <p>{t('qz.sub')}</p>
        </div>
        {free && (
          <span className="qz-free-pill">
            <Gift size={17} weight="fill" /> {t('qz.freeBanner', { n: QUIZ_FREE_MAX })}
          </span>
        )}
      </header>
      <Composer
        free={free}
        notify={notify}
        onMade={(id, how) => {
          setStart(how ?? null)
          setOpenId(id)
        }}
      />

      <section className="qz-mine">
        <div className="qz-mine-head">
          <div>
            <h2>{t('qz.mine')}</h2>
            {list.length > 0 && <small>{t('qz.mineSub', { tests: stats.tests, students: formatNumber(stats.students) })}</small>}
          </div>
          {kinds.length > 1 && (
            <div className="qz-filter" role="group" aria-label={t('qz.mine')}>
              {['all', ...kinds].map((k) => (
                <button key={k} type="button" className={k === shownKind ? 'on' : ''} aria-pressed={k === shownKind} onClick={() => setFilter(k)}>
                  {k === 'all' ? t('qz.all') : t(`qz.status.${k}`)} <b>{k === 'all' ? list.length : list.filter((q) => q.status === k).length}</b>
                </button>
              ))}
            </div>
          )}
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
            {list.filter((q) => shownKind === 'all' || q.status === shownKind).map((q) => (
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
