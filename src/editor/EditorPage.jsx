import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { preloadDeck } from '../assets.js'
import {
  LayoutTemplate, Shapes, Type, Briefcase, CloudUpload, CaseSensitive, Folder, LayoutGrid,
  Undo2, Redo2, Download, Share2, Plus, Minus, ChevronLeft, Crown, BringToFront,
  MousePointerClick, Play, Presentation, Loader2, Layers, PaintBucket, ChevronDown, Mic, MoreHorizontal, EyeOff,
} from 'lucide-react'
import { Dropdown, QalamNib, Wordmark } from '../components/ui.jsx'
import { AppModal } from '../components/Modals.jsx'
import { CoinChip } from '../components/Coins.jsx'
import { aiDeck, openCoinShop, spendCoins, useWallet } from '../coins.js'
import { ApiError } from '../api.js'
import { APPS } from '../data.js'
import { convert, detectScript } from '../lib/alifbo.js'
import Slide from './Slide.jsx'
import { BRAND_COLORS, generateSlides, getTemplate, newId, templatePages } from './templates.js'
import { downscale, patchAt, samplePage } from './layouts.jsx'
import Toolbar, { ColorPop, Pop } from './Toolbar.jsx'
import { detachDecor, detachPage } from './detach.js'
import { Present, PrintDeck } from './Present.jsx'
import { motionOf, transitionOf } from './motion.js'
import MotionPanel from './MotionPanel.jsx'
import QualityPanel from './QualityPanel.jsx'
import { fitDeck } from './quality.js'
import { fileFromLink, isImageLink, readClipboardPicture } from './linkImage.js'
import ShareDialog from './ShareDialog.jsx'
import NarrateDialog from './presenter/NarrateDialog.jsx'
import AutoPresent from './presenter/AutoPresent.jsx'
import { narrationOf } from './presenter/narration.jsx'
import ProBadge from '../components/ProBadge.jsx'
import LayoutPicker from './LayoutPicker.jsx'
import { ElementBar, ElementContextMenu } from './ElementMenu.jsx'
import DownloadPanel from './DownloadPanel.jsx'
import { PageMenu, PagePopover, shownIndexes, shownSlides } from './PageMenu.jsx'
import { getLang, t } from '../i18n/index.js'
import {
  AiPanel, AlifboPanel, AppsPanel, BrandPanel, ProjectsPanel, TemplatesPanel,
  TextPanel, UploadsPanel,
} from './panels.jsx'
import ElementsPanel from './elements/ElementsPanel.jsx'
import { placeEls, useElementDrop } from './elements/dnd.js'
import { keepImages, withAiImage } from './aiImage.js'
import './editor.css'

const RAIL = [
  { id: 'ai', label: 'Qalam AI', icon: 'nib' },
  { id: 'templates', label: 'Şablonlar', icon: LayoutTemplate },
  { id: 'elements', label: 'Elementlar', icon: Shapes },
  { id: 'text', label: 'Matn', icon: Type },
  { id: 'brand', label: 'Brend', icon: Briefcase, pro: true },
  { id: 'uploads', label: 'Yuklaş', icon: CloudUpload },
  { id: 'alifbo', label: 'Alifbo', icon: CaseSensitive },
  { id: 'projects', label: 'Loyihalar', icon: Folder },
  { id: 'apps', label: 'Ilovalar', icon: LayoutGrid, divider: true },
]

const PANEL_TITLES = {
  ai: 'Qalam AI',
  elements: 'Elementlar',
  text: 'Matn',
  brand: 'Brend',
  uploads: 'Yuklaş',
  alifbo: 'Alifbo konvertori',
  projects: 'Loyihalar',
  apps: 'Ilovalar',
}

/* Undo/redo history. `transient` updates (drag frames) skip the stack. */
function useHistory(initial) {
  const [h, setH] = useState(() => ({ past: [], present: initial, future: [] }))
  const set = useCallback(
    (updater, transient = false) =>
      setH((s) => {
        const next = typeof updater === 'function' ? updater(s.present) : updater
        if (next === s.present) return s
        return transient ? { ...s, present: next } : { past: [...s.past.slice(-80), s.present], present: next, future: [] }
      }),
    [],
  )
  const checkpoint = useCallback(() => setH((s) => ({ past: [...s.past.slice(-80), s.present], present: s.present, future: [] })), [])
  const undo = useCallback(() => setH((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past.at(-1), future: [s.present, ...s.future] } : s)), [])
  const redo = useCallback(() => setH((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s)), [])
  return { state: h.present, set, checkpoint, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 }
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5]

/** First template picked for a blank design: its pages, keeping what the user put on each blank page. */
function fillBlank(slides, tpl) {
  const pages = tpl.pages ? templatePages(tpl) : generateSlides('', 6)
  const extra = slides.slice(pages.length).map((s) => ({ ...s, themeIndex: undefined }))
  return [...pages.map((p, i) => ({ ...p, elements: slides[i]?.elements ?? [] })), ...extra]
}

// Every user-visible string on a page (any layout), not ids, image data or layout settings.
const NOT_TEXT = new Set(['id', 'type', 'image', 'images', 'imageCredits', 'src', 'side', 'answer', 'num', 'elements', 'kind', 'icon', 'hi'])
function convertTexts(node, c) {
  if (typeof node === 'string') return c(node)
  if (Array.isArray(node)) return node.map((x) => convertTexts(x, c))
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, NOT_TEXT.has(k) ? v : convertTexts(v, c)]))
  return node
}

export default function EditorPage({ initialDeck, initialPanel, onHome, onSave, onOpenDesign, notify }) {
  const [openAppId, setOpenAppId] = useState(null)
  const { premium, coins } = useWallet()
  const openApp = APPS.find((a) => a.id === openAppId)
  const history = useHistory(initialDeck)
  const { state: deck, set, checkpoint, undo, redo, canUndo, canRedo } = history
  const deckRef = useRef(deck)
  // pictures live on this device: read them all once, so the slide strip and exports draw at once
  useEffect(() => {
    preloadDeck(initialDeck).catch(() => {})
  }, [initialDeck])
  deckRef.current = deck

  /* ───── autosave (debounced; flushed on leave) ───── */
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const latest = useRef(deck)
  latest.current = deck
  useEffect(() => {
    if (deck === initialDeck) return
    pending.current = true
    setSaving(true)
    const t = setTimeout(() => {
      onSave({ ...deck, updatedAt: Date.now() })
      pending.current = false
      setSaving(false)
    }, 500)
    return () => clearTimeout(t)
  }, [deck, initialDeck, onSave])
  useEffect(
    () => () => {
      if (pending.current) onSave({ ...latest.current, updatedAt: Date.now() })
    },
    [onSave],
  )
  // save right now (before sharing), not after the autosave pause
  const flushSave = useCallback(() => {
    if (!pending.current) return
    onSave({ ...latest.current, updatedAt: Date.now() })
    pending.current = false
  }, [onSave])

  const [panel, setPanel] = useState(initialPanel ?? 'templates')
  // phones: the panel is a bottom sheet, closed at first so the slide is in view
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 640)
  const [current, setCurrent] = useState(0)
  const [sel, setSel] = useState([]) // selected element ids (Shift adds)
  const selectedId = sel.length === 1 ? sel[0] : null
  const setSelectedId = useCallback((id) => setSel(id ? [id] : []), [])
  const [playKey, setPlayKey] = useState(0) // >0: the canvas page plays its animations
  const [presenting, setPresenting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [narrating, setNarrating] = useState(false) // «AI taqdimotçi» dialog
  const [autoShow, setAutoShow] = useState(false) // the self-running presentation
  const [autoAnim, setAutoAnim] = useState(false) // «Körish» on a page without animations plays a sample entrance
  const [printing, setPrinting] = useState(false)
  const [proAsk, setProAsk] = useState(null) // 'open' | 'download' — the Pro template notice
  const clip = useRef(null) // copied elements (⌘C / ⌘V)
  const canvasRef = useRef(null)
  const imgInput = useRef(null)
  const imgTarget = useRef(null)
  const [editingId, setEditingId] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [recent, setRecent] = useState(['pitch', 'brand'])
  const [picker, setPicker] = useState(null) // the "+" button while the layout menu is open
  const [pageMenu, setPageMenu] = useState(null) // { index, at } while a page's "…" menu is open
  const [pageDl, setPageDl] = useState(null) // { index, at } while a page's own download panel is open
  const pageClip = useRef(null) // a copied page (the page menu's Copy / Paste)
  const [uploads, setUploads] = useState([])

  const tpl = getTemplate(deck.templateId)
  const theme = useMemo(() => ({ ...tpl.theme, accent: deck.accent ?? tpl.theme.accent }), [tpl, deck.accent])
  const slideIdx = Math.min(current, deck.slides.length - 1)
  const slide = deck.slides[slideIdx]
  const selectedEls = slide.elements.filter((e) => sel.includes(e.id))
  const selectedEl = selectedEls[0]

  /* ───── deck mutations ───── */
  const updateSlide = useCallback(
    (patch, transient) =>
      set((d) => ({ ...d, slides: d.slides.map((s, i) => (i === slideIdx ? { ...s, ...patch } : s)) }), transient),
    [set, slideIdx],
  )

  const updateEl = useCallback(
    (id, patch, transient = false) =>
      set(
        (d) => ({
          ...d,
          slides: d.slides.map((s, i) =>
            i === slideIdx ? { ...s, elements: s.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) } : s,
          ),
        }),
        transient,
      ),
    [set, slideIdx],
  )

  const addEl = (el) => {
    const id = newId('el')
    const offset = (slide.elements.length % 5) * 3
    updateSlide({ elements: [...slide.elements, { x: 40 + offset, y: 34 + offset, w: 20, h: 20, ...el, id }] })
    setSelectedId(id)
  }

  // Elements panel: add (centred, or where they were dropped) and fill a frame/mockup with a picture
  const insertEls = (specs, at) => {
    if (!specs?.length) return
    const made = placeEls(specs, at, slide.elements.length)
    updateSlide({ elements: [...slide.elements, ...made] })
    setSel(made.map((m) => m.id))
  }
  const fillEl = (id, src, extra = {}) => {
    const el = slide.elements.find((e) => e.id === id)
    if (!el || el.locked || (el.kind !== 'image' && el.kind !== 'mockup')) return false
    // a new picture replaces the old one's photographer credit
    updateSlide({ elements: slide.elements.map((e) => (e.id === id ? { ...e, src, credit: extra.credit } : e)), ...(el.path ? patchAt(slide, el.path, src) : {}) })
    setSel([id])
    return true
  }
  const drop = useElementDrop({
    page: () => canvasRef.current?.querySelector('.slide'),
    onInsert: insertEls,
    onFill: fillEl,
    onError: notify,
  })

  const removeEl = useCallback(
    (id) => {
      set((d) => ({
        ...d,
        slides: d.slides.map((s, i) => (i === slideIdx ? { ...s, elements: s.elements.filter((e) => e.id !== id) } : s)),
      }))
      setSelectedId(null)
    },
    [set, slideIdx],
  )

  const duplicateEl = (el) => {
    const id = newId('el')
    updateSlide({ elements: [...slide.elements, { ...el, id, x: el.x + 3, y: el.y + 3 }] })
    setSelectedId(id)
  }

  const bringFront = (el) => updateSlide({ elements: [...slide.elements.filter((e) => e.id !== el.id), el] })

  /* ───── Canva-style element actions (selection = sel) ───── */
  const changeMany = useCallback(
    (map, transient = false) =>
      set((d) => ({ ...d, slides: d.slides.map((s, i) => (i === slideIdx ? { ...s, elements: s.elements.map((e) => (map[e.id] ? { ...e, ...map[e.id] } : e)) } : s)) }), transient),
    [set, slideIdx],
  )
  const patchSel = (patch) => {
    const map = {}
    for (const e of selectedEls) map[e.id] = typeof patch === 'function' ? patch(e) : patch
    changeMany(map)
  }
  const removeSel = () => {
    const ids = selectedEls.filter((e) => !e.locked).map((e) => e.id)
    if (!ids.length) return
    updateSlide({ elements: slide.elements.filter((e) => !ids.includes(e.id)) })
    setSel([])
  }
  const pasteEls = (els, offset = 2) => {
    const copies = els.map((e) => ({ ...structuredClone(e), id: newId('el'), x: e.x + offset, y: e.y + offset, locked: false, path: undefined, fromLayout: undefined }))
    updateSlide({ elements: [...slide.elements, ...copies] })
    setSel(copies.map((c) => c.id))
  }
  const duplicateSel = () => selectedEls.length && pasteEls(selectedEls)
  const layer = (dir) => {
    const ids = new Set(sel)
    const els = [...slide.elements]
    let next = els
    if (dir === 'front') next = [...els.filter((e) => !ids.has(e.id)), ...els.filter((e) => ids.has(e.id))]
    else if (dir === 'back') next = [...els.filter((e) => ids.has(e.id)), ...els.filter((e) => !ids.has(e.id))]
    else {
      next = [...els]
      const order = dir === 'up' ? [...next.keys()].reverse() : [...next.keys()]
      for (const i of order) {
        if (!ids.has(next[i].id)) continue
        const j = dir === 'up' ? i + 1 : i - 1
        if (j < 0 || j >= next.length || ids.has(next[j].id)) continue
        ;[next[i], next[j]] = [next[j], next[i]]
      }
    }
    updateSlide({ elements: next })
  }
  // visual box of an element on the canvas, in % of the page
  const boxOf = (id) => {
    const root = canvasRef.current?.querySelector('.slide')
    const n = root?.querySelector(`[data-eid="${CSS.escape(id)}"]`)
    if (!n) return null
    const r = root.getBoundingClientRect()
    const b = n.getBoundingClientRect()
    return { x: ((b.left - r.left) / r.width) * 100, y: ((b.top - r.top) / r.height) * 100, w: (b.width / r.width) * 100, h: (b.height / r.height) * 100 }
  }
  const alignTo = (ref, where) => {
    const map = {}
    for (const e of selectedEls) {
      const b = boxOf(e.id)
      if (!b || e.locked) continue
      let dx = 0
      let dy = 0
      if (where === 'left') dx = ref.x - b.x
      if (where === 'hcenter') dx = ref.x + ref.w / 2 - (b.x + b.w / 2)
      if (where === 'right') dx = ref.x + ref.w - (b.x + b.w)
      if (where === 'top') dy = ref.y - b.y
      if (where === 'vmiddle') dy = ref.y + ref.h / 2 - (b.y + b.h / 2)
      if (where === 'bottom') dy = ref.y + ref.h - (b.y + b.h)
      map[e.id] = { x: e.x + dx, y: e.y + dy }
    }
    changeMany(map)
  }
  const unionBox = () => {
    const bs = selectedEls.map((e) => boxOf(e.id)).filter(Boolean)
    const x = Math.min(...bs.map((b) => b.x))
    const y = Math.min(...bs.map((b) => b.y))
    return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }
  }
  const distribute = (axis) => {
    const items = selectedEls.map((e) => ({ e, b: boxOf(e.id) })).filter((x) => x.b)
    if (items.length < 3) return notify('Teng taqsimlaş uçun kamida 3 ta element tanlang')
    const c = (b) => (axis === 'x' ? b.x + b.w / 2 : b.y + b.h / 2)
    items.sort((a, b) => c(a.b) - c(b.b))
    const first = c(items[0].b)
    const step = (c(items[items.length - 1].b) - first) / (items.length - 1)
    const map = {}
    items.forEach(({ e, b }, i) => {
      const d = first + step * i - c(b)
      map[e.id] = axis === 'x' ? { x: e.x + d } : { y: e.y + d }
    })
    changeMany(map)
  }
  // a text edited on the canvas also updates the page's own data (kept when the template changes)
  const commitText = (el, v) => {
    if (!v.trim() && !el.path) {
      updateSlide({ elements: slide.elements.filter((e) => e.id !== el.id) })
      setSel([])
      return
    }
    updateSlide({ elements: slide.elements.map((e) => (e.id === el.id ? { ...e, text: v } : e)), ...(el.path ? patchAt(slide, el.path, v) : {}) })
  }
  const setImage = async (el, file) => {
    if (!file?.type?.startsWith('image/')) return notify('Rasm faylini tanlang')
    const src = await downscale(file)
    updateSlide({ elements: slide.elements.map((e) => (e.id === el.id ? { ...e, src, credit: undefined } : e)), ...(el.path ? patchAt(slide, el.path, src) : {}) })
  }
  // a picture from a link (or a pasted file): replaces the selected picture, otherwise lands on the page
  const placePicture = async (source) => {
    const target = selectedEls.length === 1 && selectedEl?.kind === 'image' ? selectedEl : null
    try {
      const file = typeof source === 'string' ? (notify(t('il.loading')), await fileFromLink(source)) : source
      if (target) {
        await setImage(target, file)
        notify(t('il.replaced'))
      } else {
        const src = await downscale(file)
        setUploads((u) => [{ id: newId('u'), name: file.name, src }, ...u])
        addEl({ kind: 'image', src, w: 30, h: 40, x: 35, y: 30 })
        notify(t('il.done'))
      }
      return true
    } catch (err) {
      notify(err?.message || t('err.network'))
      return false
    }
  }
  // Ctrl/⌘+V of a picture or a picture link on the canvas (not while typing in a field)
  useEffect(() => {
    const onPaste = (e) => {
      const tg = e.target
      if (tg?.closest?.('input, textarea, [contenteditable="true"]')) return
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (file || isImageLink(text)) {
        e.preventDefault()
        return placePicture(file ?? text.trim())
      }
      // elements copied inside the editor
      if (clip.current?.length) {
        e.preventDefault()
        pasteEls(clip.current, 3)
      }
    }
    // copying elements puts a marker on the system clipboard, so an older picture link there is not pasted instead
    const onCopy = (e) => {
      if (e.target?.closest?.('input, textarea, [contenteditable="true"]') || !sel.length || window.getSelection()?.toString()) return
      e.clipboardData?.setData('text/plain', 'qalam:elements')
      e.preventDefault()
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('copy', onCopy)
    window.addEventListener('cut', onCopy)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('cut', onCopy)
    }
  })
  const play = () => {
    setAutoAnim(false)
    setPlayKey((k) => k + 1)
  }
  // «Körish»: the page's own animations; a page without any gets a sample entrance and a hint
  const preview = () => {
    if (!slide.elements.length && slide.free) return notify(t('ed.preview.empty'))
    const own = slide.elements.some((e) => e.anim?.type)
    // with a deck motion preset the page plays that; without one, a sample entrance and a hint
    const preset = Boolean(motionOf(deckRef.current))
    setAutoAnim(!own && !preset)
    setPlayKey((k) => k + 1)
    if (!own && !preset) notify(t('ed.preview.auto'))
  }
  // the sample entrance is only for that one play — elements added afterwards must not get it
  useEffect(() => {
    if (!autoAnim) return
    const tm = setTimeout(() => setAutoAnim(false), 3500)
    return () => clearTimeout(tm)
  }, [autoAnim, playKey])
  const animateAll = (type) => {
    const order = [...slide.elements].map((e) => ({ e, b: boxOf(e.id) })).sort((a, b) => (a.b?.y ?? 0) - (b.b?.y ?? 0) || (a.b?.x ?? 0) - (b.b?.x ?? 0))
    const map = {}
    order.forEach(({ e }, i) => (map[e.id] = { anim: { type, delay: Math.round(i * 0.12 * 100) / 100, dur: 0.7 } }))
    changeMany(map)
    play()
  }
  const toolbarAct = {
    patch: patchSel,
    duplicate: duplicateSel,
    remove: removeSel,
    layer,
    alignPage: (w) => alignTo({ x: 0, y: 0, w: 100, h: 100 }, w),
    alignSel: (w) => alignTo(unionBox(), w),
    distribute,
    replaceImage: (file) => selectedEl && setImage(selectedEl, file),
    replaceImageLink: (link) => placePicture(link),
    select: setSel,
    animateAll,
    play,
  }

  /* ───── the bar above the selection and the "…" / right-click menu ───── */
  const [menu, setMenu] = useState(null) // { x, y, onElement } while the menu is open
  const closeMenu = useCallback(() => setMenu(null), [])
  const selLocked = selectedEls.length > 0 && selectedEls.every((e) => e.locked)
  const menuAct = {
    copy: () => (clip.current = structuredClone(selectedEls)),
    // from the menu: a picture or picture link on the system clipboard first, then copied elements
    paste: async () => {
      const ext = await readClipboardPicture()
      if (ext) return placePicture(ext)
      if (clip.current?.length) pasteEls(clip.current, 3)
    },
    duplicate: duplicateSel,
    remove: removeSel,
    layer,
    alignPage: toolbarAct.alignPage,
    toggleLock: () => patchSel({ locked: !selLocked }),
    selectAll: () => setSel(slide.elements.filter((x) => !x.bg).map((x) => x.id)),
    addPage: () => addSlide('blank'),
  }
  const onCanvasMenu = (e) => {
    if (e.target.closest('[contenteditable="true"]')) return // the browser's own menu while typing
    e.preventDefault()
    const hit = e.target.closest('[data-eid]')?.getAttribute('data-eid')
    if (hit && !sel.includes(hit)) setSel([hit])
    if (!hit) setSel([])
    setMenu({ x: e.clientX, y: e.clientY, onElement: Boolean(hit) })
  }
  useEffect(() => setMenu(null), [slideIdx])
  // whether the system clipboard holds a picture or picture link (asked when the menu opens)
  const [clipHasPicture, setClipHasPicture] = useState(false)
  useEffect(() => {
    if (!menu) return
    let alive = true
    readClipboardPicture({ peek: true }).then((x) => alive && setClipHasPicture(Boolean(x)))
    return () => {
      alive = false
    }
  }, [menu])

  /* ───── a template page becomes free elements once it is on the canvas (Canva model) ─────
   * Its content (texts, cards, pictures) and its background artwork (cards, rings, blobs,
   * doodles, frames) both become elements, so everything on the page can be edited. Pages made
   * free before the artwork was detached get just the artwork now. */
  const pageDone = slide.free && slide.decorFree
  useEffect(() => {
    if (pageDone) return
    let alive = true
    ;(async () => {
      // let the page lay out and its fonts load (timers, not rAF: rAF stalls in background tabs)
      await new Promise((r) => setTimeout(r, 30))
      await document.fonts?.ready
      await new Promise((r) => setTimeout(r, 30))
      const el = alive && canvasRef.current?.querySelector('.slide')
      if (!el) return
      const s0 = deckRef.current?.slides?.find((s) => s.id === slide.id)
      if (!s0 || (s0.free && s0.decorFree)) return
      const parts = s0.free ? [] : detachPage(el)
      if (!parts || !alive) return
      const decor = detachDecor(el)
      set(
        (d) => ({
          ...d,
          slides: d.slides.map((s) =>
            s.id === slide.id && !(s.free && s.decorFree)
              ? {
                  ...s,
                  free: true,
                  decorFree: true,
                  bg: decor.bg,
                  themeIndex: s.themeIndex ?? slideIdx,
                  elements: [...decor.elements, ...(s.free ? s.elements : [...parts, ...s.elements])],
                }
              : s,
          ),
        }),
        true,
      )
    })()
    return () => {
      alive = false
    }
  }, [slide.id, pageDone, slideIdx, set, tpl.id])

  const applyTemplate = (id) => {
    // pages go back to the template's layout in the new look; texts were kept in the page data,
    // elements the user added stay
    set((d) => ({
      ...d,
      templateId: id,
      // a blank design (no template yet) gets the template's own pages; what the user added stays
      slides: d.templateId === 'blank' ? fillBlank(d.slides, getTemplate(id)) : d.slides.map((s) => {
        // a page drawn from scratch has no template layout to go back to
        if (!s.free || s.blank) return s
        const { free: _f, themeIndex: _t, decorFree: _d, bg: _b, ...rest } = s
        return { ...rest, elements: s.elements.filter((e) => !e.fromLayout) }
      }),
    }))
    setSel([])
    setRecent((r) => [id, ...r.filter((x) => x !== id)].slice(0, 2))
    if (getTemplate(id).pro && !deck.proPaid) setProAsk('open')
  }

  /* ───── Pro templates: free to edit, paid once per design on download ───── */
  const PRO_COST = 30
  useEffect(() => {
    if (tpl.pro && !deck.proPaid && deck.proSeen !== tpl.id) setProAsk('open')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tpl.id])
  const closeProNotice = () => {
    set((d) => ({ ...d, proSeen: tpl.id }), true)
    setProAsk(null)
  }
  // printing (from the download panel's "Print" link)
  const download = () => {
    if (tpl.pro && !deck.proPaid) return setProAsk('download')
    setPrinting(true)
  }
  // a Pro design is paid once before its first download; the panel waits for the answer
  const proWait = useRef(null)
  const beforeDownload = () =>
    tpl.pro && !deck.proPaid
      ? new Promise((resolve) => {
          proWait.current = resolve
          setProAsk('download')
        })
      : true
  const answerPro = (ok) => {
    proWait.current?.(ok)
    proWait.current = null
  }
  const payPro = async () => {
    let paid = null
    try {
      paid = await spendCoins('pro-shablon', { ref: `pro-${deck.id}` })
    } catch (err) {
      notify(err.message)
      return
    }
    if (!paid) {
      answerPro(false)
      return setProAsk(null) // not enough coins: the coin shop is open
    }
    set((d) => ({ ...d, proPaid: true, proSeen: tpl.id }), true)
    setProAsk(null)
    notify(`${paid.cost} coin yeçildi — bu dizaynni endi xohlagança yuklab olasiz`)
    // a download waiting for the payment carries on; otherwise this was the print link
    if (proWait.current) answerPro(true)
    else setPrinting(true)
  }
  const donePrinting = useCallback(() => setPrinting(false), [])
  const closePresent = useCallback(() => setPresenting(false), [])
  const closeAutoShow = useCallback(() => setAutoShow(false), [])
  // the presenter's script lives in the design; editing it is not an undo step
  const narration = useMemo(() => narrationOf(deck, getLang()), [deck])
  const setNarration = useCallback((next) => set((d) => ({ ...d, narration: next }), true), [set])

  // a new page of the chosen layout, with sample text to overwrite, right after the current one
  const addSlide = (type = 'content') => {
    const s = { ...samplePage(type), id: newId('s'), elements: [] }
    set((d) => ({ ...d, slides: [...d.slides.slice(0, slideIdx + 1), s, ...d.slides.slice(slideIdx + 1)] }))
    setCurrent(slideIdx + 1)
    setPicker(null)
  }

  const duplicateSlide = (i) => {
    set((d) => {
      const copy = { ...d.slides[i], id: newId('s'), elements: d.slides[i].elements.map((e) => ({ ...e, id: newId('el') })) }
      return { ...d, slides: [...d.slides.slice(0, i + 1), copy, ...d.slides.slice(i + 1)] }
    })
    setCurrent(i + 1)
  }

  // slides copied from another of the user's designs (the «Loyihalar» panel), placed after the
  // current one; their layout fit was measured for the other design's theme, so it is dropped
  const insertSlides = (slides) => {
    const at = current + 1
    const copies = slides.map(({ fit: _fit, ...sl }) => ({
      ...structuredClone(sl),
      id: newId('s'),
      elements: (sl.elements ?? []).map((e) => ({ ...structuredClone(e), id: newId('el') })),
    }))
    set((d) => ({ ...d, slides: [...d.slides.slice(0, at), ...copies, ...d.slides.slice(at)] }))
    setCurrent(at)
    notify(`${copies.length} ta slayd qöşildi`)
  }

  const deleteSlide = (i) => {
    if (deck.slides.length === 1) return notify('Taqdimotda kamida bitta slayd bölişi kerak')
    set((d) => ({ ...d, slides: d.slides.filter((_, j) => j !== i) }))
    setCurrent((c) => Math.max(0, c > i ? c - 1 : Math.min(c, deck.slides.length - 2)))
  }

  // the page strip's "…" menu (PageMenu.jsx); every action works on the page it was opened on
  const closePageMenu = useCallback(() => setPageMenu(null), [])
  const closePageDl = useCallback(() => setPageDl(null), [])
  const copyOfPage = (sl) => ({
    ...structuredClone(sl),
    id: newId('s'),
    elements: (sl.elements ?? []).map((e) => ({ ...structuredClone(e), id: newId('el') })),
  })
  const pageAct = {
    copy: (i) => {
      pageClip.current = structuredClone(deck.slides[i])
      notify(t('pm.copied'))
    },
    paste: (i) => {
      if (!pageClip.current) return
      const copy = copyOfPage(pageClip.current)
      set((d) => ({ ...d, slides: [...d.slides.slice(0, i + 1), copy, ...d.slides.slice(i + 1)] }))
      setCurrent(i + 1)
    },
    duplicate: (i) => duplicateSlide(i),
    remove: (i) => deleteSlide(i),
    add: (i) => {
      const sl = { ...samplePage('blank'), id: newId('s'), elements: [] }
      set((d) => ({ ...d, slides: [...d.slides.slice(0, i + 1), sl, ...d.slides.slice(i + 1)] }))
      setCurrent(i + 1)
    },
    move: (i, by) => {
      const j = i + by
      if (j < 0 || j >= deck.slides.length) return
      set((d) => {
        const slides = [...d.slides]
        ;[slides[i], slides[j]] = [slides[j], slides[i]]
        return { ...d, slides }
      })
      setCurrent(j)
    },
    toggleHidden: (i) => {
      const hide = !deck.slides[i].hidden
      set((d) => ({ ...d, slides: d.slides.map((sl, k) => (k === i ? { ...sl, hidden: hide || undefined } : sl)) }))
      notify(t(hide ? 'pm.hidden' : 'pm.shown'))
    },
    download: (i) => {
      setPageDl({ index: i, at: pageMenu?.at ?? { left: 24, top: window.innerHeight - 120, bottom: window.innerHeight - 120 } })
      setPageMenu(null)
    },
  }
  // opens the menu above the thumbnail's "…" button, or where the right-click was
  const openPageMenu = (i, el, point) => {
    if (pageMenu?.index === i && !point) return setPageMenu(null)
    const r = el.getBoundingClientRect()
    const at = point ? { left: point.x, top: point.y, bottom: point.y } : { left: r.left, top: r.top, bottom: r.bottom }
    setPageDl(null)
    setPageMenu({ index: i, at })
  }
  // a show starts on the current page, or on the next page that isn't hidden
  const showStart = () => {
    const shown = shownIndexes(deck.slides)
    const k = shown.findIndex((i) => i >= slideIdx)
    return k < 0 ? shown.length - 1 : k
  }

  // AI: Claude writes the deck on the server and the slides replace this deck one by one, live.
  // The first change is one undo step, so Ctrl+Z brings the old deck back.
  const [aiBusy, setAiBusy] = useState(null) // { written, total } while writing
  const generate = async (topic, count) => {
    if (aiBusy) return
    const plans = Math.min(15, Math.max(1, Math.ceil((count - 4) / 1.5)))
    const total = Math.max(count, plans + 4)
    const got = []
    let first = true
    const show = () => {
      set((d) => ({ ...d, name: topic, slides: got.filter(Boolean) }), !first) // only the first is an undo step
      first = false
    }
    setAiBusy({ written: 0, total })
    try {
      const ran = await aiDeck(
        { topic, plans, slides: total, lang: getLang(), prefer: tpl.prefer ?? [], script: tpl.script ?? null },
        {
          onEvent: (ev) => {
            if (ev.type === 'slide') {
              got[ev.index] = keepImages({ ...ev.slide, id: got[ev.index]?.id ?? newId('s'), elements: [] }, got[ev.index])
              show()
              if (ev.index === 0) {
                setCurrent(0)
                setSelectedId(null)
              }
              setAiBusy({ written: got.filter(Boolean).length, total })
            } else if (ev.type === 'image' && got[ev.index]) {
              got[ev.index] = withAiImage(got[ev.index], ev)
              show()
            } else if (ev.type === 'done') notify(`«${topic}» böyiça ${got.filter(Boolean).length} ta slayd yaratildi`)
            else if (ev.type === 'error') notify(ev.message)
          },
        },
      )
      if (ran) {
        // pages whose text runs over get a smaller type size (quality.js); pages already on the canvas keep theirs
        const { slides: fitted } = await fitDeck(got.filter(Boolean), theme).catch(() => ({ slides: [] }))
        const fitOf = new Map(fitted.map((x) => [x.id, x.fit]))
        set((d) => ({ ...d, slides: d.slides.map((x) => (!x.free && fitOf.get(x.id) ? { ...x, fit: fitOf.get(x.id) } : x)) }), true)
        return
      }
    } catch (err) {
      if (!(err instanceof ApiError && err.code === 'AI_OFF')) {
        notify(err.message)
        return
      }
    } finally {
      setAiBusy(null)
    }
    // AI not connected (local development without a key): the sample deck
    try {
      if (!(await spendCoins('prezentatsiya', { topic }))) return
    } catch (err) {
      notify(err.message)
      return
    }
    // structured templates build their own pages; the classic ones get title + sections
    set((d) => {
      const tpl = getTemplate(d.templateId)
      return { ...d, name: topic, slides: tpl.pages ? templatePages(tpl, { title: topic }) : generateSlides(topic, count) }
    })
    setCurrent(0)
    setSelectedId(null)
    notify(`«${topic}» böyiça ${count} ta slayd yaratildi (demo)`)
  }

  const convertDeck = (to) => {
    const c = (t) => (t ? convert(t, detectScript(t), to) : t)
    set((d) => ({
      ...d,
      name: c(d.name),
      slides: d.slides.map((s) => ({
        ...convertTexts(s, c),
        elements: s.elements.map((e) => (e.kind === 'text' ? { ...e, text: c(e.text) } : e)),
      })),
    }))
    notify('Taqdimot matnlari boşqa alifboga ötkazildi')
  }


  /* ───── keyboard ───── */
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target
      const typing = t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        e.shiftKey ? redo() : undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault()
        redo()
        return
      }
      if (typing) return
      const k = e.key.toLowerCase()
      if (mod && k === 'd' && sel.length) return e.preventDefault(), duplicateSel()
      if (mod && k === 'c' && sel.length) return (clip.current = structuredClone(selectedEls))
      if (mod && k === 'x' && sel.length) return (clip.current = structuredClone(selectedEls)), removeSel()
      // ⌘V is handled by the paste event below: a picture or picture link from outside wins over copied elements
      if (mod && k === 'a') return e.preventDefault(), setSel(slide.elements.filter((x) => !x.bg).map((x) => x.id))
      if (mod && (e.key === ']' || e.key === '[') && sel.length) return e.preventDefault(), layer(e.key === ']' ? (e.shiftKey ? 'front' : 'up') : e.shiftKey ? 'back' : 'down')
      if (mod && selectedEl?.kind === 'text' && ['b', 'i', 'u'].includes(k)) {
        e.preventDefault()
        if (k === 'b') patchSel((x) => ({ weight: (x.weight ?? 400) >= 600 ? 400 : 700 }))
        if (k === 'i') patchSel((x) => ({ italic: !x.italic }))
        if (k === 'u') patchSel((x) => ({ underline: !x.underline }))
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) return e.preventDefault(), removeSel()
      if (e.key === 'Escape') return setSel([])
      if (sel.length && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 2 : 0.3
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        changeMany(Object.fromEntries(selectedEls.filter((x) => !x.locked).map((x) => [x.id, { x: x.x + d[0], y: x.y + d[1] }])))
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') setCurrent((c) => Math.min(c + 1, deck.slides.length - 1))
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') setCurrent((c) => Math.max(c - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const selKey = sel.join(',')
  useEffect(() => {
    setEditingId(null)
  }, [selKey, slideIdx])
  useEffect(() => {
    setSel([])
    setPlayKey(0)
  }, [slideIdx])

  const pickRail = (id) => {
    if (id === panel && panelOpen) setPanelOpen(false)
    else {
      setPanel(id)
      setPanelOpen(true)
    }
  }

  /* ───── panel content ───── */
  const panelBody = {
    templates: <TemplatesPanel currentId={deck.templateId} recent={recent} onApply={applyTemplate} />,
    ai: <AiPanel onGenerate={generate} busy={aiBusy} />,
    elements: <ElementsPanel theme={theme} selected={selectedEls.length === 1 ? selectedEl : null} onAdd={insertEls} onFill={fillEl} />,
    text: <TextPanel onAdd={(t) => addEl({ kind: 'text', w: 40, h: 10, x: 30, y: 40, ...t })} onAddMany={(els) => insertEls(els)} />,
    brand: <BrandPanel accent={deck.accent} defaultAccent={tpl.theme.accent} onAccent={(c) => set((d) => ({ ...d, accent: c }))} />,
    uploads: (
      <UploadsPanel
        uploads={uploads}
        onUpload={async (f) => {
          const src = await downscale(f) // kept on this device; the design holds an asset: reference
          setUploads((u) => [{ id: newId('u'), name: f.name, src }, ...u])
        }}
        onAdd={(u) => addEl({ kind: 'image', src: u.src, w: 30, h: 40, x: 35, y: 30 })}
        onLink={placePicture}
      />
    ),
    alifbo: <AlifboPanel onConvert={convertDeck} />,
    projects: <ProjectsPanel currentId={deck.id} onOpen={onOpenDesign} onInsert={insertSlides} />,
    apps: <AppsPanel onOpenApp={setOpenAppId} />,
  }[panel]

  const swatches = [theme.accent, '#111111', '#ffffff', ...BRAND_COLORS.filter((c) => c !== theme.accent).slice(0, 5)]

  return (
    <div className="ed">
      {/* ───── Top bar ───── */}
      <header className="ed-top">
        <button className="ed-brand" onClick={onHome} title="Boş sahifa">
          <ChevronLeft size={17} className="ed-back" />
          <Wordmark size={19} />
        </button>
        <span className="ed-sep" />
        <button className="ed-ibtn" onClick={undo} disabled={!canUndo} title="Bekor qiliş (⌘Z)">
          <Undo2 size={17} />
        </button>
        <button className="ed-ibtn" onClick={redo} disabled={!canRedo} title="Qaytariş (⇧⌘Z)">
          <Redo2 size={17} />
        </button>
        <input
          className="ed-name"
          value={deck.name}
          onChange={(e) => set((d) => ({ ...d, name: e.target.value }), true)}
          onFocus={checkpoint}
          aria-label="Loyiha nomi"
        />
        <span className="ed-saved">{saving ? 'Saqlanmoqda…' : 'Saqlandi'}</span>

        <div className="ed-top-right">
          <div className="ed-zoom">
            <button onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])} aria-label="Kiçiklaştiriş">
              <Minus size={14} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])} aria-label="Kattalaştiriş">
              <Plus size={14} />
            </button>
          </div>
          <CoinChip className="light" onClick={() => openCoinShop()} />
          {tpl.pro && !deck.proPaid && (
            <button className="ed-pro-chip" onClick={() => setProAsk('open')} title="Pro şablon">
              <ProBadge size="sm" /> <span>yuklab olişda {PRO_COST} coin</span>
            </button>
          )}
          <button className="btn ed-share ed-narrate" onClick={() => setNarrating(true)} title={t('pr.buttonHint')}>
            <Mic size={15} /> <span>{t('pr.button')}</span>
          </button>
          <button className="btn ed-share ed-present" onClick={() => setPresenting(true)} title="Taqdimot qiliş (to‘liq ekran)">
            <Presentation size={15} /> <span>Taqdimot</span>
          </button>
          <button className="btn ed-share" onClick={() => setSharing(true)}>
            <Share2 size={15} /> <span>{t('share.title')}</span>
          </button>
          <Dropdown
            align="right"
            className="ex-pop"
            button={({ toggle }) => (
              <button className="btn primary" onClick={toggle}>
                <Download size={15} /> <span>{t('ex.title')}</span>
              </button>
            )}
          >
            {(close) => (
              <DownloadPanel
                slides={deck.slides}
                theme={theme}
                current={slideIdx}
                name={deck.name}
                premium={premium}
                beforeDownload={beforeDownload}
                onPrint={download}
                notify={notify}
                close={close}
              />
            )}
          </Dropdown>
        </div>
      </header>

      <div className="ed-body">
        {/* ───── Rail ───── */}
        <nav className="ed-rail">
          {RAIL.map(({ id, label, icon: Icon, pro, divider }) => (
            <div key={id} className="ed-rail-wrap">
              {divider && <span className="ed-rail-div" />}
              <button className={`ed-rail-item ${panel === id && panelOpen ? 'on' : ''}`} onClick={() => pickRail(id)}>
                <span className="ed-rail-icon">
                  {Icon === 'nib' ? <QalamNib height={20} /> : <Icon size={21} strokeWidth={1.7} />}
                  {pro && (
                    <span className="ed-rail-pro">
                      <Crown size={8} strokeWidth={2.6} />
                    </span>
                  )}
                </span>
                <span className="ed-rail-label">{label}</span>
              </button>
            </div>
          ))}
        </nav>

        {/* ───── Panel ───── */}
        {panelOpen && (
          <aside className="ed-panel">
            {panel !== 'templates' && panel !== 'elements' && <h2 className="pn-title">{PANEL_TITLES[panel]}</h2>}
            {panelBody}
          </aside>
        )}
        <button
          className={`ed-collapse ${panelOpen ? '' : 'closed'}`}
          onClick={() => setPanelOpen((o) => !o)}
          aria-label={panelOpen ? 'Panelni yopiş' : 'Panelni oçiş'}
        >
          <ChevronLeft size={15} />
        </button>

        {/* ───── Workspace ───── */}
        <main
          className="ed-work"
          onPointerDown={(e) => {
            // phones: touching the slide puts the bottom sheet away
            if (panelOpen && window.innerWidth <= 640) setPanelOpen(false)
            if (e.target === e.currentTarget) setSelectedId(null)
          }}
        >
          <div className="ed-context">
            {selectedEls.length ? (
              <Toolbar sel={selectedEls} all={slide.elements} theme={theme} act={toolbarAct} />
            ) : (
              <span className="ed-hint">
                {slide.free && (
                  <>
                    <ColorPop value={slide.bg ?? theme.bg} onChange={(c) => updateSlide({ bg: c })} title={t('el.page.bg')} theme={theme}>
                      <span className="ed-pagebg" style={{ background: slide.bg ?? theme.bg }}>
                        <PaintBucket size={13} />
                      </span>
                    </ColorPop>
                    <Pop title={t('el.page.layers')} button={<Layers size={16} />}>
                      {(close) => (
                        <div className="tb-col ed-bglayers">
                          <span className="tb-label">{t('el.page.layers')}</span>
                          {slide.elements.some((e) => e.bg) ? (
                            <>
                              <div className="tb-layers">
                                {[...slide.elements].reverse().filter((e) => e.bg).map((e) => (
                                  <button key={e.id} type="button" onClick={() => { setSel([e.id]); close() }}>
                                    <span className="tb-layer-ic" style={{ background: e.bgc ?? e.bgi ?? e.color ?? 'transparent' }} />
                                    <span className="tb-layer-name">{t('el.kind.bg')}</span>
                                  </button>
                                ))}
                              </div>
                              <small className="ed-bglayers-hint">{t('el.page.layersHint')}</small>
                            </>
                          ) : (
                            <small className="ed-bglayers-hint">{t('el.page.noLayers')}</small>
                          )}
                        </div>
                      )}
                    </Pop>
                    <span className="ed-sep" />
                  </>
                )}
                <span className="ed-hint-text">
                  <MousePointerClick size={15} /> Bosing — tanlaş · ikki marta — matnni tahrirlaş · Shift yoki ramka — bir neçtasini tanlaş
                </span>
                <span className="ed-sep ed-hint-sep" />
                <button className="ed-ibtn wide" onClick={preview} title="Sahifa animatsiyasini körish">
                  <Play size={15} /> Körish
                </button>
                <MotionPanel deck={deck} onChange={(patch) => set((d) => ({ ...d, ...patch }))} onPreview={preview} />
                <QualityPanel
                  deck={deck}
                  theme={theme}
                  onGo={(i) => {
                    setCurrent(i)
                    setSelectedId(null)
                  }}
                  // only the type-size fit is taken over, by page id: edits made meanwhile stay
                  onApply={(fitted) => {
                    const fitOf = new Map(fitted.map((x) => [x.id, x.fit]))
                    set((d) => ({ ...d, slides: d.slides.map((x) => (!x.free && fitOf.has(x.id) ? { ...x, fit: fitOf.get(x.id) } : x)) }))
                  }}
                />
              </span>
            )}
          </div>

          <div className="ed-stage" onPointerDown={(e) => e.target === e.currentTarget && setSelectedId(null)} {...drop.props}>
            {drop.busy && (
              <div className="el-drop-busy">
                <Loader2 size={26} />
              </div>
            )}
            <div className="ed-canvas" style={{ '--z': zoom }} ref={canvasRef} onContextMenu={onCanvasMenu}>
              <Slide
                key={`${slide.id}-${playKey}`}
                slide={slide}
                theme={theme}
                index={slideIdx}
                editable
                selectedIds={sel}
                editingId={editingId}
                onSelect={setSel}
                onEditEl={setEditingId}
                onChange={updateSlide}
                onElChange={updateEl}
                onElsChange={changeMany}
                onElCommitStart={checkpoint}
                onTextCommit={commitText}
                onPickImage={(el) => {
                  imgTarget.current = el
                  imgInput.current?.click()
                }}
                playing={playKey > 0}
                autoAnim={autoAnim}
                motion={motionOf(deck)}
              />
            </div>
            {!editingId && (
              <ElementBar canvasRef={canvasRef} ids={sel} locked={selLocked} act={menuAct} hidden={Boolean(menu)} onMore={(at) => setMenu({ ...at, onElement: true })} />
            )}
            {menu && (
              <ElementContextMenu
                at={menu}
                onElement={menu.onElement && selectedEls.length > 0}
                locked={selLocked}
                canPaste={Boolean(clip.current?.length) || clipHasPicture}
                act={menuAct}
                onClose={closeMenu}
              />
            )}
            <input
              ref={imgInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files[0]
                e.target.value = ''
                if (f && imgTarget.current) setImage(imgTarget.current, f)
              }}
            />
          </div>

          {/* ───── Page strip ───── */}
          <div className="ed-strip">
            {deck.slides.map((s, i) => (
              <div
                key={s.id}
                className={`ed-thumb ${i === slideIdx ? 'on' : ''} ${s.hidden ? 'is-hidden' : ''} ${pageMenu?.index === i || pageDl?.index === i ? 'menu-open' : ''}`}
                onContextMenu={(e) => {
                  e.preventDefault()
                  openPageMenu(i, e.currentTarget, { x: e.clientX, y: e.clientY })
                }}
              >
                <button className="ed-thumb-btn" onClick={() => { setCurrent(i); setSelectedId(null) }} aria-label={t('pm.title', { n: i + 1 })}>
                  <Slide slide={s} theme={theme} index={i} />
                </button>
                <span className="ed-thumb-num">{i + 1}</span>
                {s.hidden && (
                  <span className="ed-thumb-hidden" title={t('pm.hiddenBadge')}>
                    <EyeOff size={12} />
                  </span>
                )}
                <button
                  type="button"
                  className="ed-thumb-more"
                  onClick={(e) => openPageMenu(i, e.currentTarget)}
                  aria-label={t('pm.more')}
                  aria-haspopup="menu"
                  aria-expanded={pageMenu?.index === i}
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
            ))}
            {/* "+" adds an empty white page; the arrow next to it offers the template's page layouts */}
            <span className="ed-add-group">
              <button className="ed-add" onClick={() => addSlide('blank')} title={t('ed.page.add')}>
                <Plus size={20} />
              </button>
              <button
                className={`ed-add ed-add-more ${picker ? 'on' : ''}`}
                onClick={(e) => setPicker(picker ? null : e.currentTarget)}
                title={t('ed.page.layouts')}
                aria-haspopup="menu"
                aria-expanded={Boolean(picker)}
              >
                <ChevronDown size={16} />
              </button>
            </span>
            {picker && <LayoutPicker anchor={picker} theme={theme} onPick={addSlide} onClose={() => setPicker(null)} />}
          </div>
          {pageMenu && deck.slides[pageMenu.index] && (
            <PageMenu
              at={pageMenu.at}
              index={pageMenu.index}
              total={deck.slides.length}
              hidden={Boolean(deck.slides[pageMenu.index].hidden)}
              canPaste={Boolean(pageClip.current)}
              act={pageAct}
              onClose={closePageMenu}
            />
          )}
          {pageDl && deck.slides[pageDl.index] && (
            <PagePopover at={pageDl.at} onClose={closePageDl} className="ex-pop">
              <DownloadPanel
                only
                slides={deck.slides}
                theme={theme}
                current={pageDl.index}
                name={deck.name}
                premium={premium}
                beforeDownload={beforeDownload}
                onPrint={download}
                notify={notify}
                close={closePageDl}
              />
            </PagePopover>
          )}
        </main>
      </div>

      {narrating && (
        <NarrateDialog
          deck={deck}
          theme={theme}
          narration={narration}
          onChange={setNarration}
          premium={premium}
          beforeDownload={beforeDownload}
          onClose={() => setNarrating(false)}
          onStart={() => {
            flushSave()
            setNarrating(false)
            setAutoShow(true)
          }}
          notify={notify}
        />
      )}
      {autoShow && (
        <AutoPresent
          slides={shownSlides(deck.slides)}
          theme={theme}
          narration={narration}
          title={deck.name}
          start={0}
          transition={transitionOf(deck)}
          motion={motionOf(deck)}
          onClose={closeAutoShow}
        />
      )}
      {presenting && <Present slides={shownSlides(deck.slides)} theme={theme} start={showStart()} transition={transitionOf(deck)} motion={motionOf(deck)} onClose={closePresent} />}
      {sharing && <ShareDialog deckId={deck.id} flush={flushSave} onClose={() => setSharing(false)} notify={notify} />}
      {printing && <PrintDeck slides={shownSlides(deck.slides)} theme={theme} watermark={!premium} onDone={donePrinting} />}
      {proAsk && (
        <div className="pro-modal" role="dialog" aria-modal="true" onPointerDown={(e) => e.target === e.currentTarget && (proAsk === 'open' ? closeProNotice() : (answerPro(false), setProAsk(null)))}>
          <div className="pro-modal-box">
            <ProBadge size="lg" />
            <h3>{proAsk === 'open' ? `«${tpl.name}» — Pro şablon` : 'Pro şablonni yuklab oliş'}</h3>
            {proAsk === 'open' ? (
              <p>
                Bu şablon bilan <b>bemalol işlang va tahrirlang — bepul</b>. Dizaynni yuklab olganingizda bir marta <b>{PRO_COST} coin</b> yeçiladi; şundan keyin uni xohlagança yuklab olasiz.
              </p>
            ) : (
              <p>
                Bu dizayn Pro şablon asosida. Yuklab oliş uçun bir marta <b>{PRO_COST} coin</b> yeçiladi — keyingi yuklab olişlar bepul.
              </p>
            )}
            <div className="pro-modal-bal">
              Sizda: <b>{coins} coin</b>
              {coins < PRO_COST && <span> · yetmaydi, coin sotib oliş mumkin</span>}
            </div>
            <div className="pro-modal-actions">
              {proAsk === 'open' ? (
                <>
                  <button className="btn" onClick={() => { closeProNotice(); setPanel('templates'); setPanelOpen(true) }}>
                    Boşqa şablon tanlaş
                  </button>
                  <button className="btn primary" onClick={closeProNotice}>
                    Tuşundim, davom etaman
                  </button>
                </>
              ) : (
                <>
                  <button className="btn" onClick={() => { answerPro(false); setProAsk(null) }}>
                    Bekor qiliş
                  </button>
                  <button className="btn primary" onClick={payPro}>
                    {PRO_COST} coin bilan yuklab oliş
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {openApp && (
        <AppModal
          key={openApp.id}
          app={openApp}
          onClose={() => setOpenAppId(null)}
          onCreate={(app, topic) => {
            setOpenAppId(null)
            if (app.id === 'prezentatsiya') generate(topic, 10)
            else notify(`«${topic}» — ${app.name.toLowerCase()} tayyorlanmoqda… (demo, backend hali ulanmagan)`)
          }}
          onOpenPricing={() => {
            setOpenAppId(null)
            openCoinShop()
          }}
        />
      )}
    </div>
  )
}
