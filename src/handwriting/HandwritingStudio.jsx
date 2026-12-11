// «Qöl yozuvi → Word»: photos of handwritten notebook pages → a typed, professionally laid out
// Word document. The photos are prepared on the device (src/handwriting/photos.js) and read by the
// AI (POST /ai/handwriting, paid per page); the text streams into an A4 preview where words the AI
// was not sure of are highlighted. Then: download .docx, open in the document editor, or copy.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, X, Camera, ImageSquare, ArrowClockwise, ArrowCircleLeft, ArrowCircleRight, Trash, Coins, Sparkle,
  MicrosoftWordLogo, PencilSimpleLine, Copy, ArrowCounterClockwise, WarningCircle, CheckCircle, Lightbulb, StopCircle,
} from '@phosphor-icons/react'
import { aiHandwriting, costOf } from '../coins.js'
import { ApiError, errorText } from '../api.js'
import { ToolIcon } from '../files/parts.jsx'
import { blankDoc, loadDocs, saveDocs } from '../docs.js'
import { useNoReload } from '../lib/reloadGuard.js'
import { t } from '../i18n/index.js'
import { forModel, thumbOf } from './photos.js'
import { isUzbek, plainText, scriptOf, toHtml, toScript, unsureCount } from './blocks.js'
import './handwriting.css'

export const HW_MAX = 10
const MODES = ['pro', 'exact']
const SCRIPTS = ['old', 'new', 'cyr']

let seq = 0
const isImage = (f) => f && (/^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name ?? ''))

/**
 * @param {{ notify: (s: string) => void, onClose: () => void, onOpenDocs: () => void, initial?: Blob[] }} p
 *   initial: photos already chosen in the file studio
 */
export default function HandwritingStudio({ notify, onClose, onOpenDocs, initial = [] }) {
  const [photos, setPhotos] = useState([]) // { id, blob, turn, url }
  const [mode, setMode] = useState('pro')
  const [note, setNote] = useState('')
  const [phase, setPhase] = useState('pick') // pick · reading · done
  const [blocks, setBlocks] = useState([])
  const [meta, setMeta] = useState(null) // { title, lang }
  const [script, setScript] = useState(null) // Uzbek alphabet chosen for the result (null: as written)
  const [error, setError] = useState(null)
  const [drag, setDrag] = useState(false)
  const picker = useRef(null)
  const camera = useRef(null)
  const abort = useRef(null)
  const sheet = useRef(null)
  const main = useRef(null)
  useNoReload(phase === 'reading')

  const add = async (list) => {
    const files = [...list].filter(isImage)
    if (!files.length) return list.length && notify(t('hw.onlyImages'))
    const room = HW_MAX - photos.length
    if (files.length > room) notify(t('hw.tooMany', { n: HW_MAX }))
    for (const blob of files.slice(0, Math.max(0, room))) {
      const id = ++seq
      setPhotos((xs) => [...xs, { id, blob, turn: 0, url: null }])
      thumbOf(blob)
        .then((url) => setPhotos((xs) => xs.map((p) => (p.id === id ? { ...p, url } : p))))
        .catch(() => {
          setPhotos((xs) => xs.filter((p) => p.id !== id))
          notify(t('hw.badImage', { name: blob.name ?? '' }))
        })
    }
  }

  // photos picked in the file studio before the tool was opened
  const took = useRef(false)
  useEffect(() => {
    if (took.current || !initial.length) return
    took.current = true
    add(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // let go of the previews when the studio closes
  const urls = useRef(new Set())
  useEffect(() => {
    for (const p of photos) if (p.url) urls.current.add(p.url)
  }, [photos])
  useEffect(() => () => {
    abort.current?.abort()
    for (const u of urls.current) URL.revokeObjectURL(u)
  }, [])

  const turn = (id) => {
    const p = photos.find((x) => x.id === id)
    if (!p) return
    const next = (p.turn + 1) % 4
    setPhotos((xs) => xs.map((x) => (x.id === id ? { ...x, turn: next, url: null } : x)))
    thumbOf(p.blob, next).then((url) => setPhotos((xs) => xs.map((x) => (x.id === id && x.turn === next ? { ...x, url } : x))))
  }
  const move = (id, by) =>
    setPhotos((xs) => {
      const i = xs.findIndex((x) => x.id === id)
      const j = i + by
      if (i < 0 || j < 0 || j >= xs.length) return xs
      const next = [...xs]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  const remove = (id) => setPhotos((xs) => xs.filter((x) => x.id !== id))

  const cost = costOf('qolyozma', Math.max(1, photos.length))
  const reading = phase === 'reading'

  async function start() {
    if (!photos.length || reading) return
    setError(null)
    setBlocks([])
    setMeta(null)
    setScript(null)
    setPhase('reading')
    // on a phone the document is below the options: bring it into view
    if (window.matchMedia('(max-width: 900px)').matches) requestAnimationFrame(() => main.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    const ctrl = new AbortController()
    abort.current = ctrl
    let got = 0
    try {
      const images = []
      for (const p of photos) images.push(await forModel(p.blob, p.turn))
      if (ctrl.signal.aborted) return
      const ran = await aiHandwriting(
        { images, mode, ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) },
        {
          signal: ctrl.signal,
          onEvent: (ev) => {
            if (ev.type === 'block') {
              got++
              setBlocks((xs) => [...xs, ev.block])
            } else if (ev.type === 'done') {
              setMeta({ title: ev.title || '', lang: ev.lang || '' })
            } else if (ev.type === 'error') {
              setError(ev.message || t('hw.failed'))
            }
          },
        },
      )
      if (ran === null) return setPhase('pick') // not enough coins: the coin shop is open
      setPhase(got ? 'done' : 'pick')
    } catch (err) {
      if (err?.name === 'AbortError') return
      setError(err instanceof ApiError ? errorText(err.code, err.message, err.details) : err?.message || t('hw.failed'))
      setPhase(got ? 'done' : 'pick')
    } finally {
      if (abort.current === ctrl) abort.current = null
    }
  }

  const stop = () => {
    abort.current?.abort()
    abort.current = null
    setPhase(blocks.length ? 'done' : 'pick')
  }

  // keep the newest text in view while it is being read
  useEffect(() => {
    if (reading && sheet.current) sheet.current.scrollTop = sheet.current.scrollHeight
  }, [blocks, reading])

  const uzbek = isUzbek(meta?.lang) || (!meta && blocks.length > 0 && /[ʻʼ‘']|[ÖöĞğŞş]|[ўқғҳ]/i.test(plainText(blocks)))
  const written = useMemo(() => (blocks.length ? scriptOf(blocks) : null), [blocks])
  const shown = useMemo(() => (script && uzbek ? toScript(blocks, script) : blocks), [blocks, script, uzbek])
  const preview = useMemo(() => toHtml(shown, { preview: true, pageLabel: (n) => t('hw.pageN', { n }) }), [shown])
  const unsure = useMemo(() => unsureCount(blocks), [blocks])
  const title = (meta?.title || t('hw.docName')).slice(0, 80)

  async function download() {
    try {
      const { htmlToDocx } = await import('../lib/docxExport.js')
      const blob = await htmlToDocx(toHtml(shown), { title })
      const { saveBlob } = await import('../lib/saveFile.js')
      await saveBlob(blob, `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'qalamai'}.docx`)
      notify(t('hw.saved'))
    } catch (err) {
      notify(err?.message || t('hw.failed'))
    }
  }

  function openInEditor() {
    const doc = blankDoc(title, toHtml(shown))
    if (!saveDocs([doc, ...loadDocs()])) return notify(t('fe.saveFail'))
    notify(t('hw.opened'))
    onOpenDocs()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(plainText(shown))
      notify(t('hw.copied'))
    } catch {
      notify(t('hw.failed'))
    }
  }

  const again = () => {
    setBlocks([])
    setMeta(null)
    setError(null)
    setPhase('pick')
  }

  const drop = {
    onDragOver: (e) => {
      if (reading) return
      e.preventDefault()
      setDrag(true)
    },
    onDragLeave: () => setDrag(false),
    onDrop: (e) => {
      e.preventDefault()
      setDrag(false)
      if (!reading) add(e.dataTransfer.files)
    },
  }

  return (
    <div className="tw-overlay" role="dialog" aria-modal="true" aria-label={t('hw.title')}>
      <div className="tw hw">
        <header className="tw-head">
          <button className="fs-btn ghost" onClick={onClose}>
            <ArrowLeft size={16} weight="bold" /> {t('tw.back')}
          </button>
          <div className="tw-title">
            <ToolIcon id="handwriting" size={40} />
            <div>
              <h3>
                {t('hw.title')}
                <span className="fs-tag">AI</span>
              </h3>
              <p>{t('hw.lead')}</p>
            </div>
          </div>
          <button className="fs-ibtn" onClick={onClose} aria-label={t('ui.close')}>
            <X size={18} />
          </button>
        </header>

        <div className="hw-body">
          {/* ── left: the photos and the options ── */}
          <section className={`hw-side ${drag ? 'drag' : ''}`} {...drop}>
            <h4>{t('hw.photos', { n: photos.length, max: HW_MAX })}</h4>
            {photos.length ? (
              <ol className="hw-photos">
                {photos.map((p, i) => (
                  <li key={p.id}>
                    <div className="hw-thumb">
                      {p.url ? <img src={p.url} alt="" draggable="false" /> : <span className="hw-spin" />}
                      <b>{i + 1}</b>
                    </div>
                    {!reading && (
                      <div className="hw-acts">
                        <button onClick={() => move(p.id, -1)} disabled={i === 0} title={t('hw.earlier')} aria-label={t('hw.earlier')}>
                          <ArrowCircleLeft size={17} />
                        </button>
                        <button onClick={() => turn(p.id)} title={t('hw.turn')} aria-label={t('hw.turn')}>
                          <ArrowClockwise size={16} />
                        </button>
                        <button onClick={() => move(p.id, 1)} disabled={i === photos.length - 1} title={t('hw.later')} aria-label={t('hw.later')}>
                          <ArrowCircleRight size={17} />
                        </button>
                        <button className="del" onClick={() => remove(p.id)} title={t('hw.remove')} aria-label={t('hw.remove')}>
                          <Trash size={15} />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <button className="hw-drop" onClick={() => picker.current?.click()}>
                <ImageSquare size={34} weight="duotone" />
                <b>{t('hw.dropTitle')}</b>
                <span>{t('hw.dropHint')}</span>
              </button>
            )}

            {!reading && photos.length < HW_MAX && (
              <div className="hw-add">
                <button className="fs-btn ghost" onClick={() => picker.current?.click()}>
                  <ImageSquare size={16} weight="bold" /> {t('hw.addPhotos')}
                </button>
                <button className="fs-btn ghost" onClick={() => camera.current?.click()}>
                  <Camera size={16} weight="bold" /> {t('hw.camera')}
                </button>
              </div>
            )}

            <h4>{t('hw.mode')}</h4>
            <div className="hw-modes">
              {MODES.map((m) => (
                <button key={m} className={mode === m ? 'on' : ''} disabled={reading} onClick={() => setMode(m)}>
                  <b>{t(`hw.mode.${m}`)}</b>
                  <span>{t(`hw.mode.${m}.hint`)}</span>
                </button>
              ))}
            </div>

            <h4>{t('hw.note')}</h4>
            <input className="of-input" maxLength={300} disabled={reading} placeholder={t('hw.notePh')} value={note} onChange={(e) => setNote(e.target.value)} />

            <div className="hw-go">
              {reading ? (
                <button className="fs-btn ghost hw-stop" onClick={stop}>
                  <StopCircle size={17} weight="bold" /> {t('hw.stop')}
                </button>
              ) : (
                <button className="fs-btn dark" disabled={!photos.length || photos.some((p) => !p.url)} onClick={start}>
                  <Sparkle size={16} weight="fill" /> {phase === 'done' ? t('hw.readAgain') : t('hw.read')}
                  <span className="hw-cost">
                    <Coins size={13} weight="fill" /> {cost}
                  </span>
                </button>
              )}
              <p className="hw-price">{t('hw.price', { n: costOf('qolyozma', 1) })}</p>
            </div>

            <div className="hw-tips">
              <Lightbulb size={15} weight="fill" />
              <p>{t('hw.tips')}</p>
            </div>
          </section>

          {/* ── right: the document ── */}
          <section className="hw-main" ref={main}>
            {phase !== 'pick' || blocks.length ? (
              <>
                <div className="hw-bar">
                  {reading ? (
                    <span className="hw-status live">
                      <span className="hw-dot" /> {t('hw.reading')}
                    </span>
                  ) : unsure ? (
                    <span className="hw-status warn">
                      <WarningCircle size={15} weight="fill" /> {t('hw.unsure', { n: unsure })}
                    </span>
                  ) : (
                    <span className="hw-status ok">
                      <CheckCircle size={15} weight="fill" /> {t('hw.allRead')}
                    </span>
                  )}
                  {phase === 'done' && uzbek && (
                    <div className="of-seg hw-scripts" role="group" aria-label={t('hw.alphabet')}>
                      {SCRIPTS.map((s) => (
                        <button key={s} className={(script ?? written) === s ? 'on' : ''} onClick={() => setScript(s)}>
                          {t(`av.script.${s}`)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="hw-paper" ref={sheet}>
                  <article className="hw-sheet" dangerouslySetInnerHTML={{ __html: preview }} />
                  {reading && <div className="hw-caret" aria-hidden="true" />}
                </div>
                {phase === 'done' && (
                  <div className="hw-out">
                    <button className="fs-btn dark" onClick={download}>
                      <MicrosoftWordLogo size={17} weight="fill" /> {t('hw.download')}
                    </button>
                    <button className="fs-btn ghost" onClick={openInEditor}>
                      <PencilSimpleLine size={16} weight="bold" /> {t('hw.edit')}
                    </button>
                    <button className="fs-btn ghost" onClick={copy}>
                      <Copy size={16} weight="bold" /> {t('hw.copy')}
                    </button>
                    <button className="fs-btn ghost" onClick={again}>
                      <ArrowCounterClockwise size={16} weight="bold" /> {t('hw.new')}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="hw-empty">
                <div className="hw-demo" aria-hidden="true">
                  <div className="hw-note-page">
                    <i /> <i /> <i className="s" /> <i /> <i className="s" />
                  </div>
                  <Sparkle size={22} weight="fill" className="hw-spark" />
                  <div className="hw-doc-page">
                    <MicrosoftWordLogo size={22} weight="fill" />
                    <i className="h" /> <i /> <i /> <i className="s" /> <i />
                  </div>
                </div>
                <h3>{t('hw.emptyTitle')}</h3>
                <ul>
                  {t('hw.emptyPoints').split('|').map((x) => (
                    <li key={x}>
                      <CheckCircle size={15} weight="fill" /> {x}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {error && (
              <p className="hw-error">
                <WarningCircle size={16} weight="fill" /> {error}
              </p>
            )}
          </section>
        </div>

        <input ref={picker} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      </div>
    </div>
  )
}
