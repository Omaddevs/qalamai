// Small pieces shared by the teacher's pages and the student's page.
import { t } from '../i18n/index.js'

/** "30 daqiqa" / "Cheklanmagan". */
export const timeText = (m) => (m ? t('qz.minutes', { n: m }) : t('qz.noLimit'))

/** 754 → "12:34" (or "1:02:34"). */
export function clock(sec) {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** "12 daq 5 s" for a run's length. */
export const spent = (sec) => (sec == null ? '—' : sec < 60 ? t('qz.sec', { n: sec }) : t('qz.minSec', { m: Math.floor(sec / 60), s: sec % 60 }))

export function StatusChip({ status }) {
  return <span className={`qz-status s-${status}`}>{t(`qz.status.${status}`)}</span>
}

/** The OTM grade as a coloured badge: 5 aʼlo … 2 qoniqarsiz. */
export function Grade({ grade, big = false }) {
  if (grade == null) return <span className="qz-grade none">—</span>
  return (
    <span className={`qz-grade g${grade} ${big ? 'big' : ''}`} title={t(`qz.grade.${grade}`)}>
      <b>{grade}</b>
      {big && <small>{t(`qz.grade.${grade}`)}</small>}
    </span>
  )
}

export const fullName = (a) => `${a.lastName} ${a.firstName}`.trim()
