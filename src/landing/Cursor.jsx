// A collaborator's cursor with a name tag (product mock and hero). Its own file so the hero can draw
// cursors without pulling ProductMock — and with it the slide renderer — into the landing's first chunk.
import { ListBullets } from '@phosphor-icons/react'
import { t } from '../i18n/index.js'
import './cursor.css'

export function Cursor({ who, name, c }) {
  if (!c.show || c.x == null) return null
  return (
    <span className={`mk-cursor ${who} ${c.press ? 'press' : ''}`} style={{ transform: `translate(${c.x}px, ${c.y}px)` }} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18">
        <path d="M2 1.5l12.5 6.2-5.4 1.6-2.2 5.3z" />
      </svg>
      <span className="mk-cursor-name">{name}</span>
      {c.drag && (
        <span className="mk-ghost">
          <ListBullets size={12} weight="bold" /> {t('pm.el.list')}
        </span>
      )}
    </span>
  )
}
