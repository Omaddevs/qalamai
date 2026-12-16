// The other document types written by the AI, shown while they are written:
//   doc   (referat, kurs işi, mustaqil iş, dars işlanma, biznes reja) — the app's structure with the
//         "✎" hints, empty cells and sample lists filled piece by piece (aiDoc.js);
//   cards (hisobot, portfolio, taklifnoma) — the sample slides rewritten for the topic.
// The server charges and gives the coins back itself if the writing fails or is cancelled.
import { useRef, useState } from 'react'
import { useNoReload } from '../lib/reloadGuard.js'
import Slide from '../editor/Slide.jsx'
import { getTemplate } from '../editor/templates.js'
import { ApiError } from '../api.js'
import { aiFill, aiFillPages } from '../coins.js'
import { docHtml } from '../blueprints.js'
import { t } from '../i18n/index.js'
import GenerateOverlay from './GenerateOverlay.jsx'
import { appendPiece, cleanPages, docHeadings, fillPiece, numberToc, prepareDoc } from './aiDoc.js'
import { measurePages, planMore, structureSheets, trimToPages } from './docLength.js'
import { sheetsReady } from '../lib/pageCount.js'

export function useAiFill(notify) {
  const [gen, setGen] = useState(null)
  useNoReload(Boolean(gen))
  const stop = useRef(null)
  // the written pages as they are now (state updates come later): what the sheets are counted on
  const cur = useRef(null)

  /**
   * @param {{ kind: string, label: string, topic: string, lang: string, out: object, format: 'doc' | 'slides' | 'card',
   *   pages?: number, extra?: string, templateId?: string, deckKind?: string, onStart?: () => void }} o
   * Resolves false only when the AI is not connected (AI_OFF): the caller then keeps its sample.
   */
  async function run(o) {
    const isDoc = o.format === 'doc'
    const prepared = isDoc ? prepareDoc(o.out.pages) : null
    const tasks = prepared?.tasks ?? []
    const slides = isDoc ? [] : o.out.slides.map((s) => ({ ...s, elements: s.elements ?? [] }))
    if (isDoc && !tasks.length) return false // nothing to write: keep the sample as it is
    // the sheets the structure itself fills (title page, contents, lists, references), as Word lays them out
    let base = null
    try {
      if (isDoc) await sheetsReady()
      base = isDoc ? structureSheets(prepared.pages, tasks) : null
    } catch {
      base = null
    }
    const body = isDoc
      ? {
          kind: o.kind,
          topic: o.topic,
          lang: o.lang,
          pages: Math.max(1, Math.min(120, Math.round(o.pages ?? o.out.estPages ?? 10))),
          tasks: tasks.map(({ page, ex, ...x }) => x),
          measure: true,
          ...(Number.isInteger(base) ? { base: Math.min(120, base) } : {}),
          ...(o.extra ? { extra: o.extra.slice(0, 300) } : {}),
        }
      : {
          kind: o.kind,
          topic: o.topic,
          lang: o.lang,
          slides: slides.map((s) => ({
            ...(s.title != null ? { title: String(s.title).slice(0, 200) } : {}),
            ...(s.subtitle != null ? { subtitle: String(s.subtitle).slice(0, 300) } : {}),
            ...(Array.isArray(s.bullets) ? { bullets: s.bullets.slice(0, 10).map((b) => String(b).slice(0, 400)) } : {}),
          })),
          ...(o.extra ? { extra: o.extra.slice(0, 300) } : {}),
        }
    const total = isDoc ? tasks.length : slides.length
    const ctl = new AbortController()
    stop.current = ctl
    let failed = false
    let ref = null
    let target = 0 // the pages paid for, once the server asks for the count
    cur.current = prepared?.pages ?? null
    const patch = (fn) => setGen((g) => (g?.live ? fn(g) : g))
    try {
      const ran = await aiFill(body, {
        signal: ctl.signal,
        onEvent: (ev) => {
          if (ev.type === 'start') {
            ref = ev.ref
            o.onStart?.()
            setGen({
              // a document's pages are all there from the start (the structure); the text fills in
              live: { outline: isDoc ? docHeadings(o.out.pages).slice(0, 12) : slides.map((s) => s.title).filter(Boolean).slice(0, 12), written: isDoc ? o.out.pages.length : 0, progress: 0, done: false },
              isDoc,
              pages: prepared?.pages ?? null,
              slides,
              done: 0,
              total,
              o,
            })
          } else if (ev.type === 'fill' && isDoc) {
            const task = tasks[ev.id]
            if (!task) return
            const pages = (cur.current = fillPiece(cur.current, task, ev))
            patch((g) => {
              const done = g.done + 1
              // the pages are all there from the start; the bar shows how much of the text is written
              // pieces take the bar to 90 %; continuations of short sections (below) bring it further
              return { ...g, pages, done, live: { ...g.live, written: g.pages.length, progress: Math.max(g.live.progress, (0.9 * done) / total) } }
            })
          } else if (ev.type === 'more' && isDoc) {
            // a section that came out short gets more text at its end
            const task = tasks[ev.id]
            if (!task) return
            const pages = (cur.current = appendPiece(cur.current, task, ev))
            patch((g) => ({ ...g, pages, live: { ...g.live, progress: Math.min(0.99, g.live.progress + (1 - g.live.progress) * 0.25) } }))
          } else if (ev.type === 'measure' && isDoc) {
            // the server asks how many A4 sheets (as Word lays them out) the text fills
            target = ev.pages
            let plan = null
            try {
              plan = planMore(cur.current, tasks, ev.pages)
            } catch {
              plan = null
            }
            aiFillPages({ ref, round: ev.round, pages: plan?.pages ?? ev.pages, add: plan?.add ?? [] })
          } else if (ev.type === 'card' && !isDoc) {
            patch((g) => {
              const list = [...g.slides]
              const { type, i, ...texts } = ev
              if (!list[i]) return g
              list[i] = { ...list[i], ...texts }
              const done = g.done + 1
              return { ...g, slides: list, done, live: { ...g.live, written: done, progress: done / total } }
            })
          } else if (ev.type === 'done') {
            if (isDoc && target) {
              // longer than chosen: continuation text comes off the end until it fits
              try {
                cur.current = trimToPages(cur.current, target)
              } catch {
                /* keep it as it is */
              }
            }
            const pages = cur.current
            patch((g) => ({ ...g, ...(isDoc ? { pages } : {}), live: { ...g.live, written: isDoc ? g.pages.length : g.slides.length, done: true } }))
          } else if (ev.type === 'error') {
            failed = true
            setGen(null)
            notify?.(ev.message || t('hx.createFailed'))
          }
        },
      })
      if (!ran) setGen(null) // not paid: the coin shop is open
      return true
    } catch (err) {
      if (err instanceof ApiError && err.code === 'AI_OFF') return false
      if (err.name !== 'AbortError' && !failed) {
        setGen(null)
        notify?.(err.message || t('hx.createFailed'))
      }
      return true
    } finally {
      if (stop.current === ctl) stop.current = null
    }
  }

  /** The "QalamAI is writing" screen; finished documents go to onCreateDoc, slides to onCreate. */
  function overlay({ onCreate, onCreateDoc, onClose }) {
    if (!gen?.live) return null
    const { o, isDoc } = gen
    const tpl = getTemplate(o.templateId)
    return (
      <GenerateOverlay
        topic={o.topic}
        kind={o.label}
        unit={t(isDoc ? 'bp.unit.page' : 'bp.unit.slide')}
        format={isDoc ? 'doc' : o.format}
        outline={[]}
        live={gen.live}
        total={isDoc ? gen.pages.length : gen.slides.length}
        renderThumb={(i) =>
          isDoc ? (
            <div className="gn-doc">
              <div className="mp" dangerouslySetInnerHTML={{ __html: gen.pages[i] }} />
            </div>
          ) : (
            <Slide slide={gen.slides[i]} theme={tpl.theme} index={i} preview />
          )
        }
        templateName={isDoc ? 'A4' : tpl.name}
        onDone={() => {
          if (isDoc) {
            const pages = cleanPages(gen.pages)
            let sheets = null
            try {
              sheets = measurePages(pages)?.headings ?? null
            } catch {
              sheets = null
            }
            onCreateDoc({ name: o.out.name, html: docHtml(numberToc(pages, sheets)), kind: o.label, type: o.kind, ai: true })
          }
          else onCreate({ topic: o.topic, templateId: o.templateId, kind: o.deckKind, slides: gen.slides, ai: true, lang: o.lang })
          setGen(null)
          onClose?.()
        }}
        onCancel={() => {
          // the server stops writing and gives the coins back
          stop.current?.abort()
          setGen(null)
          onClose?.()
          notify?.(t('gn.cancelled'))
        }}
      />
    )
  }

  return { gen, run, overlay }
}
