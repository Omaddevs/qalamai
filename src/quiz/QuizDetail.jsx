// One test, for its teacher: the link to share (copy, QR, Telegram), live results with the OTM grade,
// how each question went, each student's answers, the questions (editable until someone starts) and
// the settings. Excel of the results and a Word copy of the test with its key.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, Copy, Check, QrCode, TelegramLogo, Eye, Play, Lock, LockOpen, Trash, DownloadSimple, MicrosoftExcelLogo, MicrosoftWordLogo, Users, ChartLineUp, Trophy, Timer, Warning,
  MagnifyingGlass, ArrowsClockwise, PencilSimple, Plus, CaretUp, CaretDown, X, CheckCircle, XCircle, SignOut, FloppyDisk, LockSimple, Exam, Sliders, ListChecks, ChartBar, Info, Robot,
} from '@phosphor-icons/react'
import { formatDate, formatNumber, t } from '../i18n/index.js'
import { saveBlob } from '../lib/saveFile.js'
import { LETTERS, QUIZ_MAX_SCORES, QUIZ_REVEAL, QUIZ_TIMES, gradeOf } from '../../shared/quiz.js'
import { deleteQuiz, getAttempt, getQuiz, quizBotLink, quizLink, resetAttempt, updateQuiz } from './api.js'
import { Grade, StatusChip, clock, fullName, spent, timeText } from './parts.jsx'

const REFRESH_MS = 12_000

function useCopy() {
  const [done, setDone] = useState(false)
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: text })
      document.body.append(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setDone(true)
    setTimeout(() => setDone(false), 1600)
  }
  return [done, copy]
}

function QrBox({ link, title }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    import('../qr/render.js').then(({ DESIGNS, renderQr }) => {
      if (live) setSvg(renderQr(link, { ...DESIGNS[0], frame: 'none', logo: 'qalam' }))
    })
    return () => {
      live = false
    }
  }, [link])
  async function download() {
    const { rasterize } = await import('../qr/render.js')
    const blob = await rasterize(svg, { px: 1400 })
    saveBlob(blob, `${(title || 'test').replace(/[\\/:*?"<>|]+/g, ' ').trim()}-QR.png`)
  }
  return (
    <div className="qz-qr">
      <div className="qz-qr-img" dangerouslySetInnerHTML={{ __html: svg }} />
      <button type="button" className="qz-btn ghost sm" onClick={download} disabled={!svg}>
        <DownloadSimple size={14} weight="bold" /> PNG
      </button>
    </div>
  )
}

function SharePanel({ quiz, onStatus, busy }) {
  const link = quizLink(quiz.code)
  const [copied, copy] = useCopy()
  const [codeCopied, copyCode] = useCopy()
  const [botCopied, copyBot] = useCopy()
  const [qr, setQr] = useState(false)
  const bot = quizBotLink(quiz.code)
  // shared inside Telegram, the bot's link is quicker: no sign-up, the test opens in the Mini App
  const tg = `https://t.me/share/url?url=${encodeURIComponent(bot)}&text=${encodeURIComponent(t('qz.shareText', { title: quiz.title }))}`

  if (quiz.status === 'draft') {
    return (
      <div className="qz-share draft">
        <div className="qz-share-text">
          <b>{t('qz.draftTitle')}</b>
          <span>{t('qz.draftSub')}</span>
        </div>
        <a className="qz-btn ghost" href={link} target="_blank" rel="noreferrer">
          <Eye size={16} weight="bold" /> {t('qz.preview')}
        </a>
        <button type="button" className="qz-btn primary" onClick={() => onStatus('open')} disabled={busy || !quiz.questions.length}>
          <Play size={16} weight="fill" /> {t('qz.publish')}
        </button>
      </div>
    )
  }

  return (
    <div className={`qz-share ${quiz.status}`}>
      <div className="qz-share-main">
        <span className="qz-label">{t('qz.linkLabel')}</span>
        <div className="qz-link">
          <LinkField link={link} />
          <button type="button" className="qz-btn primary" onClick={() => copy(link)}>
            {copied ? <Check size={16} weight="bold" /> : <Copy size={16} weight="bold" />} {copied ? t('qz.copied') : t('qz.copy')}
          </button>
        </div>
        <div className="qz-share-row">
          <button type="button" className="qz-code" onClick={() => copyCode(quiz.code)} title={t('qz.codeHint')}>
            {t('qz.code')}: <b>{quiz.code}</b> {codeCopied && <Check size={13} weight="bold" />}
          </button>
          <a className="qz-btn ghost sm tg" href={tg} target="_blank" rel="noreferrer">
            <TelegramLogo size={15} weight="fill" /> Telegram
          </a>
          <button type="button" className="qz-btn ghost sm tg" onClick={() => copyBot(bot)} title={t('qz.botHint')}>
            {botCopied ? <Check size={15} weight="bold" /> : <Robot size={15} weight="bold" />} {botCopied ? t('qz.copied') : t('qz.botLink')}
          </button>
          <button type="button" className={`qz-btn ghost sm ${qr ? 'on' : ''}`} onClick={() => setQr(!qr)}>
            <QrCode size={15} weight="bold" /> QR
          </button>
          <a className="qz-btn ghost sm" href={link} target="_blank" rel="noreferrer">
            <Eye size={15} weight="bold" /> {t('qz.preview')}
          </a>
          <span className="qz-grow" />
          {quiz.status === 'open' ? (
            <button type="button" className="qz-btn ghost sm danger" onClick={() => onStatus('closed')} disabled={busy}>
              <Lock size={15} weight="bold" /> {t('qz.close')}
            </button>
          ) : (
            <button type="button" className="qz-btn ghost sm" onClick={() => onStatus('open')} disabled={busy}>
              <LockOpen size={15} weight="bold" /> {t('qz.reopen')}
            </button>
          )}
        </div>
      </div>
      {qr && <QrBox link={link} title={quiz.title} />}
    </div>
  )
}

const LinkField = ({ link }) => (
  <input className="qz-link-input" readOnly value={link.replace(/^https?:\/\//, '')} onFocus={(e) => e.target.select()} aria-label={link} />
)

/* ───────── results ───────── */

function Kpi({ icon: Icon, label, value, sub, tone = '' }) {
  return (
    <div className={`qz-kpi ${tone}`}>
      <span className="qz-kpi-icon">
        <Icon size={18} weight="duotone" />
      </span>
      <small>{label}</small>
      <b>{value}</b>
      {sub && <em>{sub}</em>}
    </div>
  )
}

function Grades({ stats }) {
  const total = stats.finished || 1
  return (
    <div className="qz-panel qz-grades">
      <div className="qz-panel-head">
        <b>{t('qz.gradesTitle')}</b>
        <small>{t('qz.gradesSub')}</small>
      </div>
      {[5, 4, 3, 2].map((g) => {
        const n = stats.grades[g] ?? 0
        return (
          <div key={g} className={`qz-gbar g${g}`}>
            <Grade grade={g} />
            <span className="qz-gbar-name">{t(`qz.grade.${g}`)}</span>
            <span className="qz-gbar-track">
              <i style={{ width: `${(n / total) * 100}%` }} />
            </span>
            <b>{n}</b>
          </div>
        )
      })}
      <p className="qz-scale">{t('qz.scale')}</p>
    </div>
  )
}

function Items({ quiz, stats }) {
  const [open, setOpen] = useState(null)
  const rows = quiz.questions.map((q, i) => ({ q, i, s: stats.items.find((x) => x.id === q.id) }))
  return (
    <div className="qz-panel qz-items">
      <div className="qz-panel-head">
        <b>{t('qz.itemsTitle')}</b>
        <small>{t('qz.itemsSub')}</small>
      </div>
      <div className="qz-items-list">
        {rows.map(({ q, i, s }) => {
          const rate = s?.rate
          const tone = rate == null ? '' : rate >= 70 ? 'easy' : rate >= 40 ? 'mid' : 'hard'
          return (
            <div key={q.id} className={`qz-item ${open === q.id ? 'open' : ''}`}>
              <button type="button" className="qz-item-row" onClick={() => setOpen(open === q.id ? null : q.id)}>
                <span className="qz-item-n">{i + 1}</span>
                <span className="qz-item-q">{q.q}</span>
                <span className={`qz-item-rate ${tone}`}>
                  <i style={{ width: `${rate ?? 0}%` }} />
                  <b>{rate == null ? '—' : `${rate}%`}</b>
                </span>
              </button>
              {open === q.id && (
                <div className="qz-item-picks">
                  {q.o.map((o, k) => {
                    const n = s?.picks[k] ?? 0
                    const pct = stats.finished ? Math.round((n / stats.finished) * 100) : 0
                    return (
                      <div key={k} className={`qz-pick ${k === q.a ? 'ok' : ''}`}>
                        <i>{LETTERS[k]}</i>
                        <span className="qz-pick-text">{o}</span>
                        <span className="qz-pick-bar">
                          <em style={{ width: `${pct}%` }} />
                        </span>
                        <b>{n}</b>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AttemptDrawer({ quiz, row, onClose, onReset }) {
  const [a, setA] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    getAttempt(quiz.id, row.id).then(setA, (e) => setErr(e.message))
  }, [quiz.id, row.id])
  const byId = useMemo(() => new Map(quiz.questions.map((q) => [q.id, q])), [quiz.questions])
  return (
    <div className="qz-drawer-back" onClick={onClose}>
      <aside className="qz-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={fullName(row)}>
        <header>
          <div>
            <b>{fullName(row)}</b>
            <small>{[row.group, row.finishedAt ? formatDate(row.finishedAt, { dateStyle: 'medium', timeStyle: 'short' }) : t('qz.inProgress')].filter(Boolean).join(' · ')}</small>
          </div>
          <button type="button" className="qz-icon-btn" onClick={onClose} aria-label={t('qz.closeBtn')}>
            <X size={18} weight="bold" />
          </button>
        </header>
        <div className="qz-drawer-sum">
          <Grade grade={row.grade} big />
          <div>
            <b>{row.score != null ? `${formatNumber(row.score)} / ${quiz.maxScore}` : '—'}</b>
            <small>{row.correct != null ? t('qz.correctOf', { n: row.correct, total: row.total }) : t('qz.answeredOf', { n: row.answered, total: row.total })}</small>
          </div>
          <div>
            <b>{spent(row.seconds)}</b>
            <small>{t('qz.timeSpent')}</small>
          </div>
          <div className={row.leaves > 2 ? 'warn' : ''}>
            <b>{row.leaves}</b>
            <small>{t('qz.leaves')}</small>
          </div>
        </div>
        {err && <p className="qz-err">{err}</p>}
        <div className="qz-drawer-list">
          {a?.order.map((id, i) => {
            const q = byId.get(id)
            if (!q) return null
            const picked = a.answers[id]
            const ok = picked === q.a
            return (
              <div key={id} className={`qz-ans ${picked == null ? 'skip' : ok ? 'ok' : 'bad'}`}>
                <div className="qz-ans-head">
                  <span>{i + 1}</span>
                  {picked == null ? <Info size={16} weight="fill" /> : ok ? <CheckCircle size={16} weight="fill" /> : <XCircle size={16} weight="fill" />}
                  <p>{q.q}</p>
                </div>
                <div className="qz-ans-opts">
                  {q.o.map((o, k) => (
                    <span key={k} className={`${k === q.a ? 'right' : ''} ${k === picked && !ok ? 'wrong' : ''}`}>
                      <i>{LETTERS[k]}</i>
                      {o}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        <footer>
          <button type="button" className="qz-btn ghost danger" onClick={() => onReset(row)}>
            <ArrowsClockwise size={15} weight="bold" /> {t('qz.resetAttempt')}
          </button>
        </footer>
      </aside>
    </div>
  )
}

async function exportExcel(quiz, rows, stats) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'QalamAI'
  const ws = wb.addWorksheet(t('qz.tab.results'))
  ws.addRow([quiz.title]).font = { bold: true, size: 14 }
  ws.addRow([[quiz.subject, quiz.institution].filter(Boolean).join(' · ')])
  ws.addRow([`${t('qz.xl.date')}: ${formatDate(new Date(), { dateStyle: 'long' })}`, '', `${t('qz.xl.avg')}: ${stats.avg ?? '—'}%`])
  ws.addRow([])
  const head = ws.addRow(['№', t('qz.col.lastName'), t('qz.col.firstName'), t('qz.col.group'), t('qz.col.correct'), t('qz.col.total'), '%', t('qz.col.score'), t('qz.col.grade'), t('qz.col.time'), t('qz.leaves'), t('qz.col.finished')])
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  head.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B0B0D' } }
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
  })
  rows.forEach((r, i) => {
    const row = ws.addRow([i + 1, r.lastName, r.firstName, r.group, r.correct ?? '', r.total, r.percent ?? '', r.score ?? '', r.grade ?? '', r.seconds != null ? clock(r.seconds) : '', r.leaves, r.finishedAt ? new Date(r.finishedAt) : t('qz.inProgress')])
    const g = row.getCell(9)
    const fill = { 5: 'FFD9F99D', 4: 'FFBAE6FD', 3: 'FFFDE68A', 2: 'FFFECACA' }[r.grade]
    if (fill) g.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }
    row.getCell(12).numFmt = 'dd.mm.yyyy hh:mm'
  })
  ws.columns.forEach((c, i) => (c.width = [5, 18, 16, 12, 8, 7, 7, 8, 7, 9, 10, 17][i]))

  const ia = wb.addWorksheet(t('qz.itemsTitle'))
  const h2 = ia.addRow(['№', t('qz.col.question'), t('qz.col.rate'), ...LETTERS.slice(0, quiz.options), t('qz.col.key')])
  h2.font = { bold: true }
  quiz.questions.forEach((q, i) => {
    const s = stats.items.find((x) => x.id === q.id)
    ia.addRow([i + 1, q.q, s?.rate != null ? `${s.rate}%` : '—', ...q.o.map((_, k) => s?.picks[k] ?? 0), LETTERS[q.a]])
  })
  ia.getColumn(2).width = 70
  ia.getColumn(2).alignment = { wrapText: true, vertical: 'top' }

  const buf = await wb.xlsx.writeBuffer()
  saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeName(quiz.title)} — ${t('qz.tab.results')}.xlsx`)
}

const safeName = (s) => (s || 'test').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

async function exportWord(quiz) {
  const { htmlToDocx } = await import('../lib/docxExport.js')
  const head = [quiz.institution, quiz.subject].filter(Boolean).map((x) => `<p style="text-align:center">${esc(x)}</p>`).join('')
  const body = quiz.questions
    .map((q, i) => `<p><b>${i + 1}. ${esc(q.q)}</b></p>${q.o.map((o, k) => `<p>${LETTERS[k]}) ${esc(o)}</p>`).join('')}`)
    .join('')
  const key = `<h2>${esc(t('qz.word.key'))}</h2><table><tr>${quiz.questions.map((_, i) => `<td><b>${i + 1}</b></td>`).join('')}</tr><tr>${quiz.questions.map((q) => `<td>${LETTERS[q.a]}</td>`).join('')}</tr></table>`
  const html = `${head}<h1 style="text-align:center">${esc(quiz.title)}</h1><p>${esc(t('qz.word.student'))}: ____________________________ &nbsp; ${esc(t('qz.col.group'))}: __________</p>${body}<hr class="pb">${key}`
  const blob = await htmlToDocx(html, { title: quiz.title })
  saveBlob(blob, `${safeName(quiz.title)}.docx`)
}

function Results({ quiz, attempts, stats, onReload, notify }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ key: 'score', dir: -1 })
  const [open, setOpen] = useState(null)
  const [xl, setXl] = useState(false)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    const list = s ? attempts.filter((a) => `${a.firstName} ${a.lastName} ${a.group}`.toLowerCase().includes(s)) : attempts
    const val = (a) =>
      sort.key === 'name' ? fullName(a).toLowerCase() : sort.key === 'group' ? a.group.toLowerCase() : sort.key === 'time' ? (a.seconds ?? 1e9) : sort.key === 'leaves' ? a.leaves : (a.percent ?? -1)
    return [...list].sort((x, y) => (val(x) > val(y) ? 1 : val(x) < val(y) ? -1 : 0) * sort.dir)
  }, [attempts, q, sort])
  const th = (key, label) => (
    <th>
      <button type="button" className={sort.key === key ? 'on' : ''} onClick={() => setSort({ key, dir: sort.key === key ? -sort.dir : key === 'name' || key === 'group' ? 1 : -1 })}>
        {label} {sort.key === key && (sort.dir > 0 ? <CaretUp size={11} weight="bold" /> : <CaretDown size={11} weight="bold" />)}
      </button>
    </th>
  )

  async function reset(row) {
    if (!window.confirm(t('qz.resetConfirm', { name: fullName(row) }))) return
    await resetAttempt(quiz.id, row.id).catch((e) => notify?.(e.message))
    setOpen(null)
    onReload()
  }

  if (!attempts.length) {
    return (
      <div className="qz-empty-results">
        <span className="qz-pulse">
          <Users size={28} weight="duotone" />
        </span>
        <b>{quiz.status === 'draft' ? t('qz.noResultsDraft') : t('qz.noResults')}</b>
        <small>{quiz.status === 'draft' ? t('qz.noResultsDraftSub') : t('qz.noResultsSub')}</small>
      </div>
    )
  }

  return (
    <div className="qz-results">
      <div className="qz-kpis">
        <Kpi icon={Users} label={t('qz.kpi.finished')} value={formatNumber(stats.finished)} sub={stats.active ? t('qz.kpi.active', { n: stats.active }) : null} />
        <Kpi icon={ChartLineUp} label={t('qz.kpi.avg')} value={stats.avg != null ? `${stats.avg}%` : '—'} sub={stats.median != null ? t('qz.kpi.median', { n: stats.median }) : null} tone="lime" />
        <Kpi icon={Trophy} label={t('qz.kpi.best')} value={stats.best != null ? `${stats.best}%` : '—'} sub={stats.worst != null ? t('qz.kpi.worst', { n: stats.worst }) : null} />
        <Kpi icon={CheckCircle} label={t('qz.kpi.passed')} value={stats.finished ? `${Math.round((stats.passed / stats.finished) * 100)}%` : '—'} sub={t('qz.kpi.passedSub', { n: stats.passed })} />
        <Kpi icon={Timer} label={t('qz.kpi.time')} value={stats.seconds != null ? clock(stats.seconds) : '—'} />
      </div>

      <div className="qz-results-grid">
        <div className="qz-panel qz-table-panel">
          <div className="qz-table-tools">
            <label className="qz-search">
              <MagnifyingGlass size={15} weight="bold" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('qz.searchPh')} />
            </label>
            <button type="button" className="qz-icon-btn" onClick={onReload} title={t('qz.refresh')}>
              <ArrowsClockwise size={16} weight="bold" />
            </button>
            <button
              type="button"
              className="qz-btn ghost sm"
              disabled={xl}
              onClick={async () => {
                setXl(true)
                await exportExcel(quiz, rows, stats).catch((e) => notify?.(e.message))
                setXl(false)
              }}
            >
              <MicrosoftExcelLogo size={16} weight="fill" /> Excel
            </button>
          </div>
          <div className="qz-table-wrap">
            <table className="qz-table">
              <thead>
                <tr>
                  <th>#</th>
                  {th('name', t('qz.col.student'))}
                  {quiz.askGroup && th('group', t('qz.col.group'))}
                  {th('score', t('qz.col.result'))}
                  <th>{t('qz.col.grade')}</th>
                  {th('time', t('qz.col.time'))}
                  {th('leaves', t('qz.col.leaves'))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} onClick={() => setOpen(r)} className={r.status === 'active' ? 'active' : ''}>
                    <td className="n">{i + 1}</td>
                    <td className="who">
                      <b>{fullName(r)}</b>
                      {r.status === 'active' && (
                        <small className="live">
                          <i /> {t('qz.answeredOf', { n: r.answered, total: r.total })}
                        </small>
                      )}
                    </td>
                    {quiz.askGroup && <td className="grp">{r.group || '—'}</td>}
                    <td className="res">
                      {r.percent != null ? (
                        <>
                          <b>{formatNumber(r.score)}</b>
                          <small>
                            {r.correct}/{r.total} · {r.percent}%
                          </small>
                          <span className="qz-mini-bar">
                            <i style={{ width: `${r.percent}%` }} className={`g${gradeOf(r.percent)}`} />
                          </span>
                        </>
                      ) : (
                        <small>{t('qz.inProgress')}</small>
                      )}
                    </td>
                    <td>
                      <Grade grade={r.grade} />
                    </td>
                    <td className="time">{spent(r.seconds)}</td>
                    <td className={`lv ${r.leaves > 2 ? 'warn' : ''}`}>
                      {r.leaves > 2 && <Warning size={13} weight="fill" />} {r.leaves}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="qz-side">
          <Grades stats={stats} />
        </div>
      </div>

      {stats.finished > 0 && <Items quiz={quiz} stats={stats} />}
      {open && <AttemptDrawer quiz={quiz} row={open} onClose={() => setOpen(null)} onReset={reset} />}
    </div>
  )
}

/* ───────── questions ───────── */

function QuestionEdit({ q, i, options, onChange, onRemove, onMove, last }) {
  const set = (patch) => onChange({ ...q, ...patch })
  return (
    <div className="qz-qedit">
      <div className="qz-qedit-head">
        <span className="qz-qnum">{i + 1}</span>
        <textarea value={q.q} onChange={(e) => set({ q: e.target.value })} placeholder={t('qz.qPh')} rows={2} />
        <div className="qz-qedit-tools">
          <button type="button" className="qz-icon-btn" onClick={() => onMove(-1)} disabled={i === 0} aria-label={t('qz.up')}>
            <CaretUp size={14} weight="bold" />
          </button>
          <button type="button" className="qz-icon-btn" onClick={() => onMove(1)} disabled={last} aria-label={t('qz.down')}>
            <CaretDown size={14} weight="bold" />
          </button>
          <button type="button" className="qz-icon-btn danger" onClick={onRemove} aria-label={t('qz.remove')}>
            <Trash size={14} weight="bold" />
          </button>
        </div>
      </div>
      <div className="qz-qedit-opts">
        {Array.from({ length: options }, (_, k) => (
          <label key={k} className={`qz-oedit ${q.a === k ? 'ok' : ''}`}>
            <button type="button" className="qz-oedit-mark" onClick={() => set({ a: k })} aria-pressed={q.a === k} title={t('qz.markRight')}>
              {q.a === k ? <Check size={13} weight="bold" /> : LETTERS[k]}
            </button>
            <input value={q.o[k] ?? ''} onChange={(e) => set({ o: Object.assign([...q.o], { [k]: e.target.value }) })} placeholder={t('qz.optPh', { l: LETTERS[k] })} />
          </label>
        ))}
      </div>
      <input className="qz-input qz-explain" value={q.e ?? ''} onChange={(e) => set({ e: e.target.value })} placeholder={t('qz.explainPh')} />
    </div>
  )
}

function Questions({ quiz, locked, onSaved, notify }) {
  const [edit, setEdit] = useState(false)
  const [list, setList] = useState(quiz.questions)
  const [saving, setSaving] = useState(false)
  const [word, setWord] = useState(false)
  useEffect(() => setList(quiz.questions), [quiz.questions])
  const blank = () => ({ id: undefined, q: '', o: Array(quiz.options).fill(''), a: 0, e: '', d: 'medium' })

  async function save() {
    const bad = list.findIndex((x) => !x.q.trim() || x.o.length < quiz.options || x.o.some((o) => !String(o).trim()))
    if (bad >= 0) return notify?.(t('qz.err.incomplete', { n: bad + 1 }))
    setSaving(true)
    try {
      const saved = await updateQuiz(quiz.id, { questions: list.map(({ id, q, o, a, e, d }) => ({ ...(id ? { id } : {}), q: q.trim(), o: o.map((x) => x.trim()), a, e: (e ?? '').trim(), d: d ?? 'medium' })) })
      onSaved(saved)
      setEdit(false)
      notify?.(t('qz.saved'))
    } catch (e) {
      notify?.(e.message)
    } finally {
      setSaving(false)
    }
  }

  const move = (i, d) => {
    const next = [...list]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    setList(next)
  }

  return (
    <div className="qz-questions">
      <div className="qz-qbar">
        <b>{t('qz.nQuestions', { n: list.length })}</b>
        <span className="qz-grow" />
        <button
          type="button"
          className="qz-btn ghost sm"
          disabled={word || !quiz.questions.length}
          onClick={async () => {
            setWord(true)
            await exportWord(quiz).catch((e) => notify?.(e.message))
            setWord(false)
          }}
        >
          <MicrosoftWordLogo size={16} weight="fill" /> {t('qz.word')}
        </button>
        {locked ? (
          <span className="qz-locked">
            <LockSimple size={14} weight="fill" /> {t('qz.locked')}
          </span>
        ) : edit ? (
          <>
            <button type="button" className="qz-btn ghost sm" onClick={() => (setList(quiz.questions), setEdit(false))}>
              {t('qz.cancel')}
            </button>
            <button type="button" className="qz-btn primary sm" onClick={save} disabled={saving}>
              <FloppyDisk size={15} weight="bold" /> {t('qz.save')}
            </button>
          </>
        ) : (
          <button type="button" className="qz-btn primary sm" onClick={() => (setEdit(true), !list.length && setList([blank()]))}>
            <PencilSimple size={15} weight="bold" /> {t('qz.edit')}
          </button>
        )}
      </div>

      {edit ? (
        <>
          {list.map((q, i) => (
            <QuestionEdit
              key={q.id ?? `n${i}`}
              q={q}
              i={i}
              options={quiz.options}
              last={i === list.length - 1}
              onChange={(nq) => setList(list.map((x, j) => (j === i ? nq : x)))}
              onRemove={() => setList(list.filter((_, j) => j !== i))}
              onMove={(d) => move(i, d)}
            />
          ))}
          <button type="button" className="qz-add" onClick={() => setList([...list, blank()])}>
            <Plus size={16} weight="bold" /> {t('qz.addQuestion')}
          </button>
        </>
      ) : list.length ? (
        <ol className="qz-qlist">
          {list.map((q, i) => (
            <li key={q.id} className="qz-qview">
              <div className="qz-qview-head">
                <span className="qz-qnum">{i + 1}</span>
                <p>{q.q}</p>
                <span className={`qz-diff d-${q.d}`}>{t(`qz.level.${q.d}`)}</span>
              </div>
              <div className="qz-qview-opts">
                {q.o.map((o, k) => (
                  <span key={k} className={k === q.a ? 'ok' : ''}>
                    <i>{k === q.a ? <Check size={12} weight="bold" /> : LETTERS[k]}</i>
                    {o}
                  </span>
                ))}
              </div>
              {q.e && (
                <p className="qz-qview-e">
                  <Info size={13} weight="fill" /> {q.e}
                </p>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="qz-empty-results">
          <span className="qz-pulse">
            <Exam size={28} weight="duotone" />
          </span>
          <b>{t('qz.noQuestions')}</b>
        </div>
      )}
    </div>
  )
}

/* ───────── settings ───────── */

const toLocal = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function Settings({ quiz, onSaved, onDelete, notify }) {
  const [f, setF] = useState(() => ({ ...quiz, endsAt: toLocal(quiz.endsAt) }))
  const [saving, setSaving] = useState(false)
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  async function save() {
    setSaving(true)
    try {
      const saved = await updateQuiz(quiz.id, {
        title: f.title,
        subject: f.subject,
        institution: f.institution,
        timeLimit: f.timeLimit,
        maxScore: f.maxScore,
        shuffle: f.shuffle,
        askGroup: f.askGroup,
        reveal: f.reveal,
        endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null,
      })
      onSaved(saved)
      notify?.(t('qz.saved'))
    } catch (e) {
      notify?.(e.message)
    } finally {
      setSaving(false)
    }
  }
  const Toggle = ({ k, label, hint }) => (
    <label className="qz-toggle">
      <input type="checkbox" checked={Boolean(f[k])} onChange={(e) => set(k)(e.target.checked)} />
      <span className="qz-switch" />
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
    </label>
  )
  return (
    <div className="qz-settings">
      <div className="qz-panel">
        <div className="qz-panel-head">
          <b>{t('qz.set.about')}</b>
        </div>
        <label className="qz-field">
          <span className="qz-label">{t('qz.set.title')}</span>
          <input className="qz-input" value={f.title} onChange={(e) => set('title')(e.target.value.slice(0, 160))} />
        </label>
        <div className="qz-two">
          <label className="qz-field">
            <span className="qz-label">{t('qz.subject')}</span>
            <input className="qz-input" value={f.subject} onChange={(e) => set('subject')(e.target.value.slice(0, 160))} placeholder={t('qz.subjectPh')} />
          </label>
          <label className="qz-field">
            <span className="qz-label">{t('qz.set.institution')}</span>
            <input className="qz-input" value={f.institution} onChange={(e) => set('institution')(e.target.value.slice(0, 200))} placeholder={t('qz.set.institutionPh')} />
          </label>
        </div>
      </div>

      <div className="qz-panel">
        <div className="qz-panel-head">
          <b>{t('qz.set.rules')}</b>
        </div>
        <div className="qz-two">
          <label className="qz-field">
            <span className="qz-label">{t('qz.time')}</span>
            <select className="qz-select" value={f.timeLimit} onChange={(e) => set('timeLimit')(Number(e.target.value))}>
              {[...new Set([...QUIZ_TIMES, f.timeLimit])].sort((a, b) => a - b).map((m) => (
                <option key={m} value={m}>
                  {timeText(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="qz-field">
            <span className="qz-label">{t('qz.set.maxScore')}</span>
            <select className="qz-select" value={f.maxScore} onChange={(e) => set('maxScore')(Number(e.target.value))}>
              {[...new Set([...QUIZ_MAX_SCORES, f.maxScore])].sort((a, b) => a - b).map((m) => (
                <option key={m} value={m}>
                  {t('qz.points', { n: m })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="qz-field">
          <span className="qz-label">{t('qz.set.endsAt')}</span>
          <input className="qz-input" type="datetime-local" value={f.endsAt} onChange={(e) => set('endsAt')(e.target.value)} />
          <small className="qz-hint">{t('qz.set.endsAtHint')}</small>
        </label>
        <Toggle k="shuffle" label={t('qz.set.shuffle')} hint={t('qz.set.shuffleHint')} />
        <Toggle k="askGroup" label={t('qz.set.askGroup')} hint={t('qz.set.askGroupHint')} />
        <div className="qz-field">
          <span className="qz-label">{t('qz.set.reveal')}</span>
          <div className="qz-reveal">
            {QUIZ_REVEAL.map((r) => (
              <button key={r} type="button" className={f.reveal === r ? 'on' : ''} onClick={() => set('reveal')(r)}>
                <b>{t(`qz.reveal.${r}`)}</b>
                <small>{t(`qz.reveal.${r}.x`)}</small>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="qz-settings-foot">
        <button type="button" className="qz-btn ghost danger" onClick={onDelete}>
          <Trash size={15} weight="bold" /> {t('qz.delete')}
        </button>
        <span className="qz-grow" />
        <button type="button" className="qz-btn primary" onClick={save} disabled={saving}>
          <FloppyDisk size={16} weight="bold" /> {t('qz.save')}
        </button>
      </div>
    </div>
  )
}

/* ───────── the page ───────── */

export default function QuizDetail({ id, onBack, notify }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)

  const load = () =>
    getQuiz(id).then(
      (r) => {
        setD(r)
        setErr('')
        setTab((cur) => cur ?? (r.attempts.length ? 'results' : 'questions'))
      },
      (e) => (e.status === 404 ? onBack() : setErr(e.message)),
    )
  useEffect(() => {
    load()
  }, [id])
  // live results while the test is open and the page is in front
  useEffect(() => {
    if (d?.quiz.status !== 'open') return
    timer.current = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    return () => clearInterval(timer.current)
  }, [d?.quiz.status, id])

  async function setStatus(status) {
    setBusy(true)
    try {
      const quiz = await updateQuiz(id, { status })
      setD((x) => ({ ...x, quiz }))
      notify?.(t(`qz.toast.${status}`))
    } catch (e) {
      notify?.(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!window.confirm(t('qz.deleteConfirm'))) return
    await deleteQuiz(id).then(onBack, (e) => notify?.(e.message))
  }

  if (err) {
    return (
      <div className="qz">
        <button type="button" className="qz-back" onClick={onBack}>
          <ArrowLeft size={16} weight="bold" /> {t('qz.back')}
        </button>
        <p className="qz-err">{err}</p>
      </div>
    )
  }
  if (!d) return <div className="page-loading" role="status" aria-busy="true" />

  const { quiz, attempts, stats } = d
  const locked = attempts.length > 0
  const TABS = [
    ['results', ListChecks, t('qz.tab.results'), stats.started || null],
    ['questions', Exam, t('qz.tab.questions'), quiz.questions.length],
    ['settings', Sliders, t('qz.tab.settings')],
  ]

  return (
    <div className="qz qz-detail">
      <button type="button" className="qz-back" onClick={onBack}>
        <ArrowLeft size={16} weight="bold" /> {t('qz.back')}
      </button>
      <header className="qz-dhead">
        <div className="qz-dhead-main">
          <div className="qz-dhead-chips">
            <StatusChip status={quiz.status} />
            {quiz.subject && <span className="qz-tag">{quiz.subject}</span>}
          </div>
          <h1>{quiz.title || t('qz.untitled')}</h1>
          <div className="qz-dhead-meta">
            <span>
              <Exam size={15} weight="duotone" /> {t('qz.nQuestions', { n: quiz.questions.length })}
            </span>
            <span>
              <ChartBar size={15} weight="duotone" /> {t('qz.optionsN', { n: quiz.options })}
            </span>
            <span>
              <Timer size={15} weight="duotone" /> {timeText(quiz.timeLimit)}
            </span>
            <span>
              <Trophy size={15} weight="duotone" /> {t('qz.points', { n: quiz.maxScore })}
            </span>
            {quiz.endsAt && (
              <span>
                <SignOut size={15} weight="duotone" /> {formatDate(quiz.endsAt, { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            )}
          </div>
        </div>
      </header>

      <SharePanel quiz={quiz} onStatus={setStatus} busy={busy} />

      <nav className="qz-tabs" role="tablist">
        {TABS.map(([key, Icon, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>
            <Icon size={16} weight={tab === key ? 'fill' : 'bold'} /> {label}
            {n != null && <em>{n}</em>}
          </button>
        ))}
      </nav>

      {tab === 'results' && <Results quiz={quiz} attempts={attempts} stats={stats} onReload={load} notify={notify} />}
      {tab === 'questions' && <Questions quiz={quiz} locked={locked} notify={notify} onSaved={(q) => setD((x) => ({ ...x, quiz: q }))} />}
      {tab === 'settings' && <Settings key={quiz.updatedAt} quiz={quiz} notify={notify} onDelete={remove} onSaved={(q) => setD((x) => ({ ...x, quiz: q }))} />}
    </div>
  )
}
