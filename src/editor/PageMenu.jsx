// Canva-style page menu for the page strip: the "…" button on a page thumbnail (or a right-click on
// it) opens copy / paste / duplicate / delete / add / move / hide / download for that page.
// Everything is drawn in a portal with fixed positions, so the strip's horizontal scrolling never
// clips the menu or the download panel, and they always sit above the canvas and its toolbars.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, ClipboardPaste, Copy, CopyPlus, Download, Eye, EyeOff, FilePlus, Trash2 } from 'lucide-react'
import { t } from '../i18n/index.js'

/** Indexes of the pages a show or a download uses: hidden pages are left out (all of them, if every page is hidden). */
export function shownIndexes(slides) {
  const shown = slides.map((_, i) => i).filter((i) => !slides[i].hidden)
  return shown.length ? shown : slides.map((_, i) => i)
}

/** The pages a show uses. */
export const shownSlides = (slides) => shownIndexes(slides).map((i) => slides[i])

/** Keeps a fixed box inside the window: above `at` when there is room (the strip is at the bottom), otherwise below. */
function usePlace(ref, at) {
  const [pos, setPos] = useState(null)
  useLayoutEffect(() => {
    const m = ref.current?.getBoundingClientRect()
    if (!m) return
    const gap = 8
    const above = at.top - m.height - gap
    const top = above >= gap ? above : Math.min(at.bottom + gap, window.innerHeight - m.height - gap)
    setPos({ left: Math.max(gap, Math.min(at.left, window.innerWidth - m.width - gap)), top: Math.max(gap, top) })
  }, [ref, at.left, at.top, at.bottom])
  return pos
}

/** Closes on a press outside `ref` (not on the press that opened it), on Escape and on resize. */
function useDismiss(ref, onClose, keep) {
  useEffect(() => {
    const away = (e) => !ref.current?.contains(e.target) && !keep?.(e.target) && onClose()
    const esc = (e) => e.key === 'Escape' && onClose()
    const id = setTimeout(() => {
      document.addEventListener('pointerdown', away)
      document.addEventListener('contextmenu', away)
    })
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', onClose)
    return () => {
      clearTimeout(id)
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('contextmenu', away)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', onClose)
    }
  }, [ref, onClose, keep])
}

function Row({ icon: Icon, label, onClick, disabled, danger }) {
  return (
    <button type="button" role="menuitem" className={`em-row ${danger ? 'danger' : ''}`} onClick={onClick} disabled={disabled}>
      <Icon size={16} />
      <span className="em-label">{label}</span>
    </button>
  )
}

/**
 * @param {{ at: {left:number,top:number,bottom:number}, index: number, total: number, hidden: boolean,
 *   canPaste: boolean, act: object, onClose: () => void }} p
 */
export function PageMenu({ at, index, total, hidden, canPaste, act, onClose }) {
  const ref = useRef(null)
  const pos = usePlace(ref, at)
  // the "…" button that opened the menu toggles it itself
  useDismiss(ref, onClose, (el) => el.closest?.('.ed-thumb-more'))

  const run = (fn) => () => {
    fn(index)
    onClose()
  }

  return createPortal(
    <div
      ref={ref}
      className="em-menu pm-menu"
      style={pos ?? { left: at.left, top: at.top, visibility: 'hidden' }}
      role="menu"
      aria-label={t('pm.title', { n: index + 1 })}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="pm-head">{t('pm.title', { n: index + 1 })}</div>
      <Row icon={Copy} label={t('em.copy')} onClick={run(act.copy)} />
      <Row icon={ClipboardPaste} label={t('em.paste')} onClick={run(act.paste)} disabled={!canPaste} />
      <Row icon={CopyPlus} label={t('pm.duplicate')} onClick={run(act.duplicate)} />
      <Row icon={Trash2} label={t('pm.delete')} onClick={run(act.remove)} disabled={total < 2} danger />
      <span className="em-sep" />
      <Row icon={FilePlus} label={t('pm.add')} onClick={run(act.add)} />
      <Row icon={ArrowLeft} label={t('pm.left')} onClick={run((i) => act.move(i, -1))} disabled={index === 0} />
      <Row icon={ArrowRight} label={t('pm.right')} onClick={run((i) => act.move(i, 1))} disabled={index === total - 1} />
      <Row icon={hidden ? Eye : EyeOff} label={t(hidden ? 'pm.show' : 'pm.hide')} onClick={run(act.toggleHidden)} />
      <span className="em-sep" />
      <Row icon={Download} label={t('pm.download')} onClick={() => act.download(index)} />
    </div>,
    document.body,
  )
}

/** A popover in a portal next to a page thumbnail (the page's own download panel). */
export function PagePopover({ at, onClose, className = '', children }) {
  const ref = useRef(null)
  const pos = usePlace(ref, at)
  // the download panel opens its own lists inside itself; a press in them stays inside `ref`
  useDismiss(ref, onClose)
  return createPortal(
    <div ref={ref} className={`popover pm-pop ${className}`} style={pos ?? { left: at.left, top: at.top, visibility: 'hidden' }}>
      {children}
    </div>,
    document.body,
  )
}
