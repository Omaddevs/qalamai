import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowCounterClockwise, ArrowClockwise, DownloadSimple, Check, X, Keyboard } from '@phosphor-icons/react'
import { Loader2 } from 'lucide-react'
import { SCRIPTS } from '../lib/alifbo.js'
import { TYPE_KEY, TYPE_MODES, typeKey } from '../../shared/alifboTyping.js'
import { mergeParagraphs, nextPara, openDocx, prevPara, removeEmptyParagraph, restore, saveDocx, snapshot, splitParagraph, applyParagraph } from '../lib/docxModel.js'
import { caretOffset, hiddenTest, nextStyleFn, readParagraph, renderDocx, setCaret, textLength } from '../lib/docxView.js'
import { saveBlob } from '../lib/saveFile.js'
import { t } from '../i18n/index.js'

const UNDO_LIMIT = 60
const loadTyping = () => {
  try {
    const v = localStorage.getItem(TYPE_KEY)
    return TYPE_MODES.includes(v) ? v : 'off'
  } catch {
    return 'off'
  }
}

/**
 * Edits the text of a Word file in place. The file's own XML is what changes, so its template — styles, fonts,
 * sizes, tables, pictures, numbering, headers, footers and page layout — stays exactly as it was.
 * onSave(blob) gets the edited file; onClose() leaves without saving.
 */
export default function DocxTextEditor({ blob, fileName, typing: initialTyping, onSave, onClose }) {
  const host = useRef(null)
  const scroller = useRef(null)
  const model = useRef(null)
  const undo = useRef([])
  const redo = useRef([])
  const lastEdit = useRef({ at: 0, el: null })
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [typing, setTyping] = useState(() => initialTyping || loadTyping())
  const [, bump] = useState(0) // undo / redo buttons follow the stacks
  const [zoom, setZoom] = useState(1)

  const labels = { header: t('av.ed.header'), footer: t('av.ed.footer'), footnotes: t('av.ed.footnotes'), endnotes: t('av.ed.endnotes') }

  const paras = () => Array.from(host.current?.querySelectorAll('.dxe-p') || [])
  const focusedPara = () => {
    const sel = document.getSelection()
    const n = sel?.focusNode
    const el = n && (n.nodeType === 1 ? n : n.parentElement)?.closest?.('.dxe-p')
    return el && host.current?.contains(el) ? el : null
  }

  const render = useCallback((focus) => {
    const m = model.current
    if (!m || !host.current) return
    const top = scroller.current?.scrollTop ?? 0
    const page = renderDocx(m, labels)
    // the old page is dead from here on: removing its focused paragraph fires focusout, and its stale text must
    // not be written back over the new state
    const old = host.current.firstElementChild
    if (old) old.__dead = true
    host.current.replaceChildren(page)
    if (scroller.current) scroller.current.scrollTop = top
    if (focus) {
      const el = focus.p ? paras().find((x) => x.__p === focus.p) : paras()[focus.index]
      if (el) setCaret(el, focus.offset ?? 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Puts one paragraph's DOM text back into its XML. When that added a run or removed an atom, the page is drawn
   * again (keeping the caret), so the view always maps 1:1 onto the XML. Returns true in that case.
   */
  const live = (el) => !!el?.__p && el.isConnected && !el.closest('.dxe-page')?.__dead
  const sync = (el) => {
    if (!live(el)) return false
    const read = readParagraph(el)
    const structural = applyParagraph(el.__p, read).structural || read.loose
    if (structural) {
      const focused = focusedPara() === el
      render(focused ? { p: el.__p, offset: caretOffset(el) } : null)
    }
    return structural
  }

  const caretState = () => {
    const el = focusedPara()
    if (!el) return null
    return { index: paras().indexOf(el), offset: caretOffset(el) }
  }

  /** Saves the state for undo; true when writing the current paragraph back redrew the page. */
  const pushUndo = () => {
    const el = focusedPara()
    const redrawn = el ? sync(el) : false
    undo.current.push({ snap: snapshot(model.current), caret: caretState() })
    if (undo.current.length > UNDO_LIMIT) undo.current.shift()
    redo.current = []
    bump((x) => x + 1)
    return redrawn
  }

  const step = (from, to) => {
    const m = model.current
    if (!m || !from.current.length) return
    const el = focusedPara()
    if (el) sync(el)
    to.current.push({ snap: snapshot(m), caret: caretState() })
    const { snap, caret } = from.current.pop()
    restore(m, snap)
    render(caret && caret.index >= 0 ? caret : null)
    lastEdit.current = { at: 0, el: null }
    setDirty(true)
    bump((x) => x + 1)
  }
  const doUndo = () => step(undo, redo)
  const doRedo = () => step(redo, undo)

  // open the file
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const m = await openDocx(new Uint8Array(await blob.arrayBuffer()))
        if (!alive) return
        model.current = m
        setReady(true)
      } catch {
        if (alive) setError(t('av.doc.err.read'))
      }
    })()
    return () => {
      alive = false
      for (const url of model.current?.__urls?.values() || []) URL.revokeObjectURL(url)
    }
  }, [blob])

  useLayoutEffect(() => {
    if (ready) render(null)
  }, [ready, render])

  // the page is drawn at its real size; narrow screens see it scaled down
  useEffect(() => {
    if (!ready) return
    const fit = () => {
      const page = host.current?.firstElementChild
      const box = scroller.current
      if (!page || !box) return
      const room = box.clientWidth - 24
      setZoom(Math.min(1, room / page.offsetWidth))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ready])

  // no page scroll behind the editor
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  /* ───── editing ───── */

  const isHidden = () => hiddenTest(model.current)

  const split = (el) => {
    const p = el.__p
    pushUndo()
    const off = Math.max(0, caretOffset(paras().find((x) => x.__p === p) || el))
    const p2 = splitParagraph(p, off, { isHidden: isHidden(), nextStyle: nextStyleFn(model.current) })
    render({ p: p2, offset: 0 })
    setDirty(true)
  }

  const joinBack = (el) => {
    const p = el.__p
    const prev = prevPara(p)
    pushUndo()
    if (prev) {
      const at = mergeParagraphs(prev, p, isHidden())
      if (at < 0) {
        undo.current.pop()
        return
      }
      render({ p: prev, offset: at })
      setDirty(true)
      return
    }
    // after a table or at a cell's start: an empty paragraph goes away, the caret moves to the text before it
    const list = paras()
    const before = list[list.findIndex((x) => x.__p === p) - 1]
    if (removeEmptyParagraph(p, isHidden())) {
      render(before ? { p: before.__p, offset: Number.MAX_SAFE_INTEGER } : null)
      setDirty(true)
    } else undo.current.pop()
  }

  const joinForward = (el) => {
    const p = el.__p
    const next = nextPara(p)
    if (!next) return
    pushUndo()
    const at = mergeParagraphs(p, next, isHidden())
    if (at < 0) {
      undo.current.pop()
      return
    }
    render({ p, offset: at })
    setDirty(true)
  }

  // live typing (Latin keyboard → chosen script), like the file editor
  const lastSwap = useRef(null)
  const replaceBefore = (node, off, del, ins) => {
    if (del) {
      const range = document.createRange()
      range.setStart(node, off - del)
      range.setEnd(node, off)
      const sel = document.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
    }
    document.execCommand('insertText', false, ins)
  }

  const onBeforeInput = (e) => {
    const el = e.target.closest?.('.dxe-p')
    if (!el || !model.current) return
    const type = e.inputType
    if (type.startsWith('format') || type === 'insertFromDrop' || type === 'deleteByDrag' || type === 'insertLink') {
      e.preventDefault()
      return
    }
    if (type === 'historyUndo' || type === 'historyRedo') {
      e.preventDefault()
      if (type === 'historyUndo') doUndo()
      else doRedo()
      return
    }
    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      e.preventDefault()
      split(el)
      return
    }
    const sel = document.getSelection()
    const collapsed = sel?.isCollapsed
    if (collapsed && type === 'deleteContentBackward' && caretOffset(el) === 0) {
      e.preventDefault()
      joinBack(el)
      return
    }
    if (collapsed && type === 'deleteContentForward' && caretOffset(el) >= textLength(el)) {
      e.preventDefault()
      joinForward(el)
      return
    }

    // a pause or another paragraph starts a new undo step
    const now = Date.now()
    const fresh = now - lastEdit.current.at > 1200 || lastEdit.current.el !== el
    lastEdit.current = { at: now, el }
    setDirty(true)
    if (fresh && pushUndo()) {
      // the paragraph was just drawn again: the browser's own action would land in the old nodes
      lastEdit.current = { at: now, el: focusedPara() }
      if (type === 'insertText' && e.data) {
        e.preventDefault()
        document.execCommand('insertText', false, e.data)
      } else if (type.startsWith('delete')) {
        e.preventDefault()
        document.execCommand(type === 'deleteContentForward' ? 'forwardDelete' : 'delete')
      }
      return
    }

    // the caret sits between spans (an empty run, a fresh line): the text goes into the span next to it, so it
    // takes that run's formatting right away instead of floating outside it
    if (type === 'insertText' && e.data && !e.isComposing && collapsed && sel.rangeCount) {
      const a = sel.anchorNode
      if (!(a.nodeType === 3 && a.parentElement?.closest('.dxe-t'))) {
        const box = a.nodeType === 3 ? null : a
        let after = box?.childNodes[sel.anchorOffset]
        const before = box?.childNodes[sel.anchorOffset - 1]
        if (box?.classList?.contains('dxe-t')) after = box // inside an empty span
        const span = after?.classList?.contains('dxe-t') ? after : before?.classList?.contains('dxe-t') ? before : null
        if (span) {
          e.preventDefault()
          const r = typing !== 'off' ? typeKey('', e.data, typing) : null
          const ins = r ? r.ins : e.data
          let tn = span === after ? span.firstChild : span.lastChild
          if (!tn || tn.nodeType !== 3) {
            tn = document.createTextNode('')
            if (span === after) span.insertBefore(tn, span.firstChild)
            else span.appendChild(tn)
          }
          const at = span === after ? 0 : tn.length
          tn.insertData(at, ins)
          const range = document.createRange()
          range.setStart(tn, at + ins.length)
          range.collapse(true)
          sel.removeAllRanges()
          sel.addRange(range)
          lastSwap.current = null
          return
        }
      }
    }

    if (typing === 'off' || e.isComposing) return
    const node = sel?.anchorNode
    if (!sel?.rangeCount || !collapsed || !node) {
      lastSwap.current = null
      return
    }
    const off = sel.anchorOffset
    const text = node.nodeType === 3 ? node.data : ''
    if (type === 'deleteContentBackward') {
      const last = lastSwap.current
      if (last && last.node === node && last.off === off && text.slice(off - last.ins.length, off) === last.ins) {
        e.preventDefault()
        replaceBefore(node, off, last.ins.length, last.prev)
      }
      lastSwap.current = null
      return
    }
    if (type !== 'insertText' || !e.data || [...e.data].length !== 1) {
      lastSwap.current = null
      return
    }
    const before = text.slice(0, off)
    const r = typeKey(before, e.data, typing)
    if (!r) {
      lastSwap.current = null
      return
    }
    e.preventDefault()
    const prev = before.slice(before.length - r.del)
    replaceBefore(node, off, r.del, r.ins)
    const after = document.getSelection()
    lastSwap.current = r.del ? { node: after.anchorNode, off: after.anchorOffset, ins: r.ins, prev } : null
  }

  // React's onBeforeInput has no inputType: listen to the native event
  const handlers = useRef({})
  handlers.current = { onBeforeInput }
  useEffect(() => {
    const el = host.current
    const fn = (e) => handlers.current.onBeforeInput(e)
    el.addEventListener('beforeinput', fn)
    return () => el.removeEventListener('beforeinput', fn)
  }, [])

  const onKeyDown = (e) => {
    const mod = e.metaKey || e.ctrlKey
    if (!mod) return
    const k = e.key.toLowerCase()
    if (k === 'z' || k === 'y') {
      e.preventDefault()
      if (k === 'y' || e.shiftKey) doRedo()
      else doUndo()
    } else if (k === 'b' || k === 'i' || k === 'u') e.preventDefault()
    else if (k === 's') {
      e.preventDefault()
      save()
    }
  }

  // paste as plain text; every new line becomes a new paragraph with the same formatting
  const onPaste = (e) => {
    const el = e.target.closest?.('.dxe-p')
    e.preventDefault()
    if (!el) return
    const text = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ')
    if (!text) return
    pushUndo()
    lastEdit.current = { at: Date.now(), el }
    const lines = text.split('\n')
    let cur = el
    lines.forEach((line, i) => {
      if (i > 0) {
        sync(cur)
        const p = cur.__p
        const live = paras().find((x) => x.__p === p) || cur
        const p2 = splitParagraph(p, Math.max(0, caretOffset(live)), { isHidden: isHidden(), nextStyle: nextStyleFn(model.current) })
        render({ p: p2, offset: 0 })
        cur = paras().find((x) => x.__p === p2)
      }
      if (line && cur) document.execCommand('insertText', false, line)
    })
    setDirty(true)
  }

  // leaving a paragraph writes it back (and draws it again if it got a new run)
  const onFocusOut = (e) => {
    const el = e.target.closest?.('.dxe-p')
    const read = live(el) ? readParagraph(el) : null
    if (read && (applyParagraph(el.__p, read).structural || read.loose)) {
      const next = e.relatedTarget?.closest?.('.dxe-p')
      render(next?.__p ? { p: next.__p, offset: caretOffset(next) } : null)
    }
    lastSwap.current = null
  }

  const build = async () => {
    const el = focusedPara()
    if (el) sync(el)
    return saveDocx(model.current)
  }

  const save = async () => {
    if (!model.current || saving) return
    setSaving(true)
    try {
      onSave(await build())
    } catch {
      setError(t('av.ed.saveFail'))
      setSaving(false)
    }
  }

  const download = async () => {
    if (!model.current) return
    try {
      await saveBlob(await build(), fileName)
    } catch {
      setError(t('av.ed.saveFail'))
    }
  }

  const close = () => {
    if (dirty && !window.confirm(t('av.ed.discard'))) return
    onClose()
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const pickTyping = (mode) => {
    setTyping(mode)
    try {
      localStorage.setItem(TYPE_KEY, mode)
    } catch {
      /* private mode */
    }
  }
  const scriptLabel = (id) => SCRIPTS.find((s) => s.id === id)?.label

  return (
    <div className="dxe" role="dialog" aria-modal="true" aria-label={fileName}>
      <div className="dxe-bar">
        <div className="dxe-name">
          <b title={fileName}>{fileName}</b>
          <span>{t('av.ed.hint')}</span>
        </div>
        <div className="dxe-tools">
          <div className="seg dxe-typing" title={t('fe.typingHint')}>
            <Keyboard size={15} className="dxe-kb" aria-hidden="true" />
            {['off', 'new', 'cyr'].map((m) => (
              <button key={m} className={typing === m ? 'on' : ''} onClick={() => pickTyping(m)}>
                {m === 'off' ? t('fe.typingOff') : scriptLabel(m)}
              </button>
            ))}
          </div>
          <button className="icon-btn" onClick={doUndo} disabled={!undo.current.length} title={t('fe.undo')} aria-label={t('fe.undo')}>
            <ArrowCounterClockwise size={17} />
          </button>
          <button className="icon-btn" onClick={doRedo} disabled={!redo.current.length} title={t('fe.redo')} aria-label={t('fe.redo')}>
            <ArrowClockwise size={17} />
          </button>
          <button className="btn dxe-btn" onClick={download} disabled={!ready}>
            <DownloadSimple size={16} />
            <span>{t('av.doc.download')}</span>
          </button>
          <button className="btn primary dxe-btn" onClick={save} disabled={!ready || saving}>
            {saving ? <Loader2 size={16} className="avd-spin" /> : <Check size={16} weight="bold" />}
            <span>{t('av.ed.save')}</span>
          </button>
          <button className="icon-btn" onClick={close} title={t('av.ed.close')} aria-label={t('av.ed.close')}>
            <X size={18} />
          </button>
        </div>
      </div>
      {error && <p className="avd-err dxe-err">{error}</p>}
      <div className="dxe-scroll" ref={scroller}>
        {!ready && !error && (
          <div className="dxe-loading">
            <Loader2 size={22} className="avd-spin" />
          </div>
        )}
        <div
          className="dxe-host"
          ref={host}
          style={{ zoom }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={onFocusOut}
          onDrop={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          translate="no"
        />
      </div>
    </div>
  )
}
