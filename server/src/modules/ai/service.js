// Claude for QalamAI. One call writes a whole presentation and streams it slide by slide; the
// pictures are found while the next slides are still being written.
import Anthropic from '@anthropic-ai/sdk'
import { aiKeyWatch } from '../../lib/aiKeyWatch.js'
import { BRIEF_SYSTEM, SYSTEM, briefPrompt, continuePrompt, cleanBrief, cleanCheck, cleanSlide, deckPrompt, jsonLineReader, lineReader, localize, parseLine, parseObject, planSplit, PLAN_FIXED, scriptOwners } from './deck.js'
import { pickImage } from './images.js'
import { FILL_SYSTEM, LENGTH_KINDS, MEASURE_ROUNDS, SHORT, WORDS_PER_PAGE, cardsPrompt, cleanCard, cleanPiece, docBudget, docPrompt, morePrompt, pieceWords, splitTasks } from './fill.js'
import { cleanNarration, narratePrompt, narrateSystem } from './narrate.js'
import { HW_SYSTEM, cleanBlock, hwContent, unsureCount } from './handwriting.js'
import { QUIZ_SYSTEM, cleanEnd, cleanQuestion, quizPrompt } from './quiz.js'
import { cleanDesign, encodeDesign } from '../../../../shared/aiDesign.js'

// models that can hand a declined request to another model inside the same call
const FALLBACK_MODELS = /^claude-(opus-5-5|sonnet-5-5|fable-5-[12]|opus-5)$/

/** Pages built around a picture: without one they become a page that needs none (withoutPicture). */
const PICTURE_PAGES = new Set(['media', 'photo', 'chapter', 'features'])

/** The same content on a layout without a picture frame. */
export function withoutPicture(slide) {
  const { title = '' } = slide
  switch (slide.type) {
    case 'photo':
      return { type: 'statement', kicker: slide.kicker ?? '', text: title, note: slide.text ?? '' }
    case 'chapter':
      return { type: 'section', title, subtitle: slide.text ?? '', ...(slide.num ? { num: slide.num } : {}) }
    case 'features':
      return { type: 'cards', title, cards: slide.features.map((f) => ({ title: f.title, text: f.text })) }
    default: {
      const { text = '', bullets = [] } = slide
      const sentences = text.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)
      return { type: 'content', title, bullets: [...sentences, ...bullets].slice(0, 5) }
    }
  }
}

/** A slide with a picture put at a nested place ('images.1', 'items.2.image'); its credit kept beside. */
export function setPath(slide, path, url, credit) {
  const keys = path.split('.')
  const put = (node, [k, ...rest]) => {
    const copy = Array.isArray(node) ? [...node] : { ...(node ?? {}) }
    copy[k] = rest.length ? put(copy[k], rest) : url
    return copy
  }
  return { ...put(slide, keys), ...(credit ? { imageCredits: { ...(slide.imageCredits ?? {}), [path]: credit } } : {}) }
}

/** At most `n` of the given jobs run at once (picture searches: free libraries limit bursts). */
export function gate(n) {
  let active = 0
  const waiting = []
  const next = () => {
    if (active >= n || !waiting.length) return
    active++
    const { fn, resolve, reject } = waiting.shift()
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active--
        next()
      })
  }
  return (fn) =>
    new Promise((resolve, reject) => {
      waiting.push({ fn, resolve, reject })
      next()
    })
}

export class AiError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/**
 * @param {{ key: string, model: string, effort: string }} cfg
 * @param {{ log?: object, web?: object, meter?: object }} o  web: a web image search (webImages.js) for pictures the free libraries lack;
 *   meter: lib/aiMeter.js — every call's tokens and cost go to the admin panel's live balance
 */
export function createAi(cfg, { log, web = null, meter = null } = {}) {
  const client = new Anthropic({ apiKey: cfg.key, maxRetries: 2, timeout: 20 * 60_000, fetch: aiKeyWatch.fetch })
  meter?.client(client, 'ai')
  const tag = (source, fn) => (meter ? meter.tag(source, fn) : fn)

  /**
   * Writes a presentation. Calls `emit` with
   *   { type: 'design', id } (with design: the deck's own design, an "ai-…" template id) ·
   *   { type: 'outline', items } · { type: 'slide', index, slide } · { type: 'image', index, image, credit }
   * and resolves with { slides, usage } when every slide and picture is in.
   */
  async function deck({ topic, plans, slides, lang, source = null, sources = null, outline: planItems = null, needs = null, prefer = [], design = false, original = false, script = null }, { emit, signal }) {
    const briefed = source?.role === 'brief' || Boolean(sources?.some((d) => d.role === 'brief'))
    let designed = null
    // a scripted design (shared/deckScripts.js) has exactly the pages asked for
    const total = script ? slides : planSplit(plans, slides).reduce((a, b) => a + b, 0) + PLAN_FIXED
    let brand = '' // a scripted deck's field (the cover's kicker), shown in every page's header
    let mark = '' // a scripted deck's round mark (the cover's icon for the subject), on every page
    const local = localize(lang)
    const out = []
    const pictures = []
    const used = new Set() // picture addresses already on a slide of this deck
    const cover = {} // the cover's picture request: the deck's subject, a fallback for other slides
    const lookup = gate(5) // picture searches of this deck running at once
    const kept = [] // every picture put on a slide, in order
    const empty = [] // picture places of a scripted page still empty: { index, path }
    let outline = null
    let owners = null // a scripted deck's plan item of each page
    let check = null // a brief's closing check: which requirement is met on which slide

    const onLine = (json, line) => {
      if (json.design && typeof json.design === 'object') {
        if (!design || designed) return
        const spec = cleanDesign(json.design)
        if (spec) {
          designed = encodeDesign(spec)
          emit({ type: 'design', id: designed })
        }
        return
      }
      if (Array.isArray(json.outline) && !outline) {
        outline = local(json.outline.map((x) => String(x).slice(0, 80)).slice(0, plans))
        return emit({ type: 'outline', items: outline })
      }
      if (Array.isArray(json.check)) {
        if (!briefed || check) return
        check = cleanCheck(json, total)
        if (check) emit({ type: 'check', items: check.map((x) => ({ ...x, need: local(x.need) })) })
        return
      }
      if (out.length >= total) return
      const cleaned = cleanSlide(json, script)
      if (!cleaned) return log?.warn({ line: line.slice(0, 200) }, 'ai deck: slide dropped')
      const { _img, _imgs, ...slide } = local(cleaned)
      if (script && slide.type === 'title' && slide.kicker) brand = slide.kicker
      if (script && brand && slide.type !== 'title') slide.brand = brand
      if (script && slide.type === 'title' && slide.mark) mark = slide.mark
      if (script && mark && slide.type !== 'title') slide.mark = mark
      // a chapter opener shows its number: the openers are counted in order
      if (slide.type === 'opener') slide.num = out.filter((x) => x.type === 'opener').length + 1
      // the header's three section names: the plan items (crimson pages show them top right)
      if (script === 'crimson' && outline?.length && slide.type !== 'title') slide.nav = outline.slice(0, 3).map((x) => String(x).slice(0, 24))
      const index = out.length
      // «Qizil korporativ»: every page's header lists the plan items, the page's own one in bold
      if (script === 'scarlet' && outline?.length) {
        slide.nav = outline.slice(0, 5).map((x) => String(x).slice(0, 26))
        const on = (owners ??= scriptOwners(script, plans, total))[index] - 1
        if (on >= 0 && on < slide.nav.length) slide.navOn = on
      }
      out.push(slide)
      emit({ type: 'slide', index, slide })
      // the cover's picture request (also when it comes with the page's other pictures)
      const coverWant = _img ?? _imgs?.find((x) => x.path === 'image')
      if (coverWant && slide.type === 'title' && !cover.q) Object.assign(cover, { q: coverWant.q, alt: coverWant.alt, kind: coverWant.kind })
      // the page's pictures: its main one ('image') and, on some scripted pages, more at other places
      const wants = [...(_img ? [{ ..._img, path: 'image' }] : []), ...(_imgs ?? [])]
      for (const want of wants) pictures.push(findPicture(index, slide, want))
    }
    const badLine = (line) => log?.warn({ line: line.slice(0, 200) }, 'ai deck: unreadable line')

    /** Puts a found picture at its place on a slide and tells the browser. */
    function place(index, path, found) {
      const main = path === 'image'
      out[index] = main ? { ...out[index], image: found.url, imageCredit: found.credit } : setPath(out[index], path, found.url, found.credit)
      emit({ type: 'image', index, image: found.url, credit: found.credit, ...(main ? {} : { path }) })
    }

    /**
     * A scripted design is drawn around its pictures: a place still empty at the end gets one of the
     * deck's own pictures again (a different one than the page already shows, the least used first)
     * rather than an empty frame.
     */
    function fillEmpty() {
      if (!kept.length) return
      const count = new Map(kept.map((x) => [x.url, 1]))
      for (const { index, path } of empty) {
        const onPage = new Set(JSON.stringify(out[index]).match(/"(?:https?:\/\/|\/api\/v1\/ai\/pic\/)[^"]+"/g)?.map((x) => x.slice(1, -1)) ?? [])
        const choice = [...kept].sort((a, b) => (onPage.has(a.url) - onPage.has(b.url)) || count.get(a.url) - count.get(b.url))[0]
        count.set(choice.url, count.get(choice.url) + 1)
        place(index, path, choice)
      }
    }

    /** Looks up one picture of a slide and puts it at its place (`want.path`), or leaves the page without it. */
    function findPicture(index, slide, { path, about: what, ...want }) {
      const about = slide.type === 'title' ? topic || slide.title : `${what ? `${what} — ` : ''}${slide.title} (${topic || 'presentation'})`
      const main = path === 'image'
      const pick = (w, exclude = null) => lookup(() => (signal?.aborted ? null : pickImage(w, { judge, exclude, log, web })))
      return (
        pick({ ...want, about })
          // the same picture on two slides: the later one looks again, without the pictures already used
          .then((found) => (found && used.has(found.url) ? pick({ ...want, about }, new Set(used)) : found))
          // nothing shows this slide's own subject: a picture of the deck's subject (the cover's) will do
          .then((found) => (found || !cover.q || (main && !PICTURE_PAGES.has(out[index]?.type) && !script) ? found : pick({ q: cover.q, alt: cover.alt, kind: cover.kind, about }, new Set(used))))
          .then((found) => {
            if (signal?.aborted) return
            if (found && used.has(found.url)) found = null
            if (found) used.add(found.url)
            if (found) {
              kept.push(found)
              place(index, path, found)
            } else if (script) {
              empty.push({ index, path })
            } else if (main && PICTURE_PAGES.has(out[index].type)) {
              // no picture that really shows it: a page that needs none instead of an empty picture frame
              out[index] = withoutPicture(out[index])
              emit({ type: 'slide', index, slide: out[index] })
            }
          })
      )
    }

    const params = {
      model: cfg.model,
      max_tokens: 32000,
      system: SYSTEM,
      output_config: { effort: cfg.effort },
      messages: [{ role: 'user', content: deckPrompt({ topic, plans, slides, lang, source, sources, outline: planItems, needs, prefer, design, original, script }) }],
    }
    const withFallback = FALLBACK_MODELS.test(cfg.model)
    /** One model answer read line by line into the deck; resolves with its text and final message. */
    const answer = async (messages) => {
      const p = { ...params, messages }
      const stream = withFallback
        ? client.beta.messages.stream({ ...p, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
        : client.messages.stream(p, { signal })
      const reader = jsonLineReader(onLine, badLine)
      let text = ''
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          text += event.delta.text
          reader.push(event.delta.text)
        }
      }
      reader.end()
      return { text, final: await stream.finalMessage() }
    }

    let { text: said, final } = await answer(params.messages)
    if (final.stop_reason === 'refusal') throw new AiError('AI_REFUSED', 'Bu mavzuda taqdimot yozib bölmadi — boşqa mavzu tanlang.')
    // the model stopped before the number of slides the user chose: it goes on from where it stopped
    for (let round = 0; round < 2 && out.length >= 1 && out.length < total && !signal?.aborted; round++) {
      const have = out.length
      log?.warn({ have, total, stop: final.stop_reason }, 'ai deck: fewer slides than asked, continuing')
      const more = await answer([...params.messages, { role: 'assistant', content: said.trimEnd() }, { role: 'user', content: continuePrompt(have, total) }])
      final = more.final
      if (final.stop_reason === 'refusal' || out.length === have) break
      said = `${said.trimEnd()}\n${more.text.trim()}`
    }
    await Promise.all(pictures)
    if (script && !signal?.aborted) fillEmpty()

    if (out.length < Math.min(3, total)) throw new AiError('AI_EMPTY', 'AI javobi töliq kelmadi — qaytadan urinib köring.')
    log?.info({ model: final.model, slides: out.length, stop: final.stop_reason, usage: final.usage }, 'ai deck done')
    return { slides: out, outline, check, design: designed, usage: final.usage, model: final.model }
  }

  /**
   * Reads an attached brief or proposal before the deck is written: what kind it is, the topic, the
   * sections and the requirements. A small model and one short answer, so it costs no coins.
   */
  async function brief({ text, docs = null, lang }, { signal } = {}) {
    const res = await client.messages.create(
      { model: cfg.judgeModel || cfg.model, max_tokens: 3000, system: BRIEF_SYSTEM, output_config: { effort: 'low' }, messages: [{ role: 'user', content: briefPrompt({ text, docs, lang }) }] },
      { signal },
    )
    if (res.stop_reason === 'refusal') throw new AiError('AI_REFUSED', 'Bu faylni tahlil qilib bölmadi.')
    const out = cleanBrief(parseObject(res.content.filter((b) => b.type === 'text').map((b) => b.text).join('')))
    if (!out) throw new AiError('AI_EMPTY', 'Tahlil javobi kelmadi — qaytadan urinib köring.')
    log?.info({ model: res.model, kind: out.kind, outline: out.outline.length, needs: out.needs.length, usage: res.usage }, 'ai brief done')
    return localize(lang)(out)
  }

  /**
   * Looks at the candidate pictures and answers which one shows the wanted subject (1-based), 0 for none.
   * A small model is enough for this; a wrong but similar picture (boxing for judo) must be refused.
   */
  async function judge(want, shown) {
    const content = [
      { type: 'text', text: `Presentation slide: ${want.about}\nThe picture must show: ${want.q}${want.alt ? ` (also: ${want.alt})` : ''}` },
      ...shown.flatMap((c, i) => [
        { type: 'text', text: `Image ${i + 1}${c.title ? ` — file name: ${c.title}` : ''}` },
        { type: 'image', source: { type: 'base64', media_type: c.media, data: c.data } },
      ]),
      {
        type: 'text',
        text:
          want.kind === 'real'
            ? 'Which image clearly shows exactly this subject — the right person, place, building, sport, animal or object? A similar but different subject is wrong (boxing is not judo, any mosque is not a named mosque). Prefer a sharp, well-composed photo without large text or watermarks. Answer with only {"pick": N}: N is the image number, or 0 if none fits.'
            : 'Which image best illustrates this idea for the slide — clearly on its subject, so a viewer connects it with the slide at once? A picture of a different subject is wrong (boxing for a judo slide, a random landscape for a cyber-security slide). Prefer a sharp, well-composed photo without large text or watermarks. Answer with only {"pick": N}: N is the image number, or 0 if none fits.',
      },
    ]
    const res = await client.messages.create({ model: cfg.judgeModel, max_tokens: 600, output_config: { effort: 'low' }, messages: [{ role: 'user', content }] })
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ')
    const n = Number(/"pick"\s*:\s*(\d+)/.exec(text)?.[1] ?? /\b(\d+)\b/.exec(text)?.[1] ?? 0)
    return Number.isInteger(n) && n >= 0 && n <= shown.length ? n : 0
  }

  /** One streamed call; every complete output line goes to onLine. Resolves with the final message. */
  async function streamCall({ system, user, maxTokens, cache = false }, onLine, signal) {
    const reader = lineReader(onLine)
    // a system prompt shared by several calls at once (a document written in parts) is cached
    const sys = cache ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system
    const params = { model: cfg.model, max_tokens: maxTokens, system: sys, output_config: { effort: cfg.effort }, messages: [{ role: 'user', content: user }] }
    const stream = FALLBACK_MODELS.test(cfg.model)
      ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
      : client.messages.stream(params, { signal })
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') reader.push(event.delta.text)
    }
    reader.end()
    const final = await stream.finalMessage()
    if (final.stop_reason === 'refusal') throw new AiError('AI_REFUSED', 'Bu mavzuda yozib bölmadi — boşqa mavzu tanlang.')
    return final
  }

  /**
   * Writes the missing pieces of a document. Emits { type: 'fill', id, p | items | text | blocks | tests }
   * per piece, then { type: 'more', id, p | blocks } for text added to the end of a piece.
   * A long document is written in parts at the same time (each part knows the whole outline); pieces
   * that did not come are asked for again; sections shorter than their word budget are continued
   * (up to two rounds); then, when `measure(round)` is given, the browser's count of real A4 sheets
   * ({ pages, add: [{ id, words }] }, or null) leads further continuations until the pages are reached.
   * @param {{ kind: string, topic: string, lang: string, pages: number, tasks: object[], extra?: string }} o
   */
  async function doc(o, { emit, signal: outer, measure = null }) {
    // one refusal or the user leaving stops every part
    const stopAll = new AbortController()
    const signal = stopAll.signal
    if (outer?.aborted) stopAll.abort()
    outer?.addEventListener('abort', () => stopAll.abort(), { once: true })
    const local = localize(o.lang)
    const tasks = new Map(o.tasks.map((x) => [x.id, x]))
    const budget = docBudget(o)
    const got = new Map() // id → the piece as written (continuations appended), for the next rounds
    const outline = [...new Set(o.tasks.map((x) => x.h).filter(Boolean))].slice(0, 80)
    const run = gate(3)
    const usage = { calls: 0, output: 0 }
    let lastError = null
    let model = cfg.model

    const call = async (prompt, maxTokens, onPiece) => {
      try {
        const final = await streamCall({ system: FILL_SYSTEM, user: prompt, maxTokens, cache: true }, (line) => {
          const piece = cleanPiece(parseLine(line), tasks)
          if (piece) onPiece(piece)
        }, signal)
        usage.calls++
        usage.output += final.usage?.output_tokens ?? 0
        model = final.model
        if (final.stop_reason === 'max_tokens') log?.warn({ kind: o.kind }, 'ai doc part hit max_tokens')
      } catch (err) {
        // the user went away, or the model will not write on this topic: stop everything
        if (signal.aborted || err?.code === 'AI_REFUSED') {
          stopAll.abort()
          throw err
        }
        lastError = err
        log?.warn({ err: err?.message, kind: o.kind }, 'ai doc part failed')
      }
    }
    // ~3 tokens a word for Uzbek/Russian (JSON and thinking included), tests and lists beyond the budget
    const tokensFor = (part, words) =>
      Math.min(64_000, 6000 + Math.round(words * 3.4) + part.reduce((a, x) => a + (x.t === 'tests' ? (x.n ?? 10) * 180 : x.t === 'list' ? 500 : x.t === 'cell' || x.t === 'inline' ? 120 : 0), 0))
    const write = (list) => {
      const parts = splitTasks(list, budget)
      const many = parts.length > 1
      return Promise.all(
        parts.map((part) =>
          run(() => {
            const words = part.reduce((a, x) => a + (budget.get(x.id) ?? 0), 0)
            const prompt = docPrompt({ ...o, tasks: part, budget, outline: many ? outline : null })
            return call(prompt, tokensFor(part, words), (piece) => {
              if (got.has(piece.id)) return
              got.set(piece.id, piece)
              emit({ type: 'fill', ...local(piece) })
            })
          }),
        ),
      )
    }

    await write(o.tasks)
    // pieces that did not come (a part failed or a line was broken): asked for once more
    const missing = o.tasks.filter((x) => !got.has(x.id))
    if (missing.length && got.size) await write(missing)

    // continues pieces at their end: items [{ task, piece, add }] → 'more' events
    const extend = (list) => {
      const tables = Math.max(0, ...[...got.values()].flatMap((pc) => (pc.blocks ?? []).map((b) => Number(/^(\d+)/.exec(b.table?.title ?? '')?.[1] ?? 0))))
      const groups = splitTasks(list.map((x) => ({ ...x.task, _s: x })), new Map(list.map((x) => [x.task.id, x.add])))
      return Promise.all(
        groups.map((g) =>
          run(() => {
            const items = g.map((x) => x._s)
            const add = items.reduce((a, x) => a + x.add, 0)
            return call(morePrompt({ ...o, items, tables }), Math.min(64_000, 5000 + Math.round(add * 3.4)), (piece) => {
              const prev = got.get(piece.id)
              if (!prev || !items.some((x) => x.task.id === piece.id)) return
              const kind = prev.blocks ? 'blocks' : 'p'
              if (!piece[kind]) return
              got.set(piece.id, { ...prev, [kind]: [...prev[kind], ...piece[kind]] })
              emit({ type: 'more', ...local({ id: piece.id, [kind]: piece[kind] }) })
            })
          }),
        ),
      )
    }

    if (LENGTH_KINDS.has(o.kind)) {
      // sections shorter than their budget are continued
      for (let round = 0; round < 2; round++) {
        const short = o.tasks
          .filter((x) => got.has(x.id) && budget.has(x.id))
          .map((x) => ({ task: x, piece: got.get(x.id), add: budget.get(x.id) - pieceWords(got.get(x.id)) }))
          .filter(({ task, add }) => add >= 120 && add > budget.get(task.id) * (1 - SHORT))
        if (!short.length) break
        await extend(short)
      }
      // then the browser lays the document out on real A4 sheets (as Word does) and says how many
      // it fills and how many words each section still needs; up to MEASURE_ROUNDS times
      const room = [...budget.values()].reduce((a, w) => a + w, 0)
      let given = 0
      for (let round = 0; measure && round < MEASURE_ROUNDS && !signal.aborted; round++) {
        const r = await measure(round)
        if (!r || signal.aborted || r.pages >= o.pages) break
        // no more than the missing pages (and a little) per round, and 60 % of the budget in all
        const cap = Math.min(Math.round((o.pages - r.pages + 1) * WORDS_PER_PAGE * 1.5), Math.round(room * 0.6) - given)
        const items = []
        let sum = 0
        for (const { id, words } of r.add ?? []) {
          const task = tasks.get(id)
          if (!task || !budget.has(id) || !got.has(id) || items.some((x) => x.task.id === id)) continue
          const add = Math.min(words, cap - sum)
          if (add < 40) continue
          items.push({ task, piece: got.get(id), add })
          sum += add
        }
        if (!items.length) break
        given += sum
        await extend(items)
      }
    }

    if (got.size < Math.max(1, Math.ceil(tasks.size * 0.3))) {
      if (lastError) throw lastError
      throw new AiError('AI_EMPTY', 'AI javobi töliq kelmadi — qaytadan urinib köring.')
    }
    const words = [...budget.keys()].reduce((a, id) => a + (got.has(id) ? pieceWords(got.get(id)) : 0), 0)
    const want = [...budget.values()].reduce((a, w) => a + w, 0)
    log?.info({ model, kind: o.kind, pages: o.pages, pieces: got.size, of: tasks.size, words, want, calls: usage.calls, output: usage.output }, 'ai doc done')
    return { filled: got.size, words, want }
  }

  /** Rewrites a small slide document for the topic. Emits { type: 'card', i, title?, subtitle?, bullets? }. */
  async function cards(o, { emit, signal }) {
    const local = localize(o.lang)
    const done = new Set()
    const final = await streamCall({ system: FILL_SYSTEM, user: cardsPrompt(o), maxTokens: 16000 }, (line) => {
      const card = cleanCard(parseLine(line), o.slides.length)
      if (!card || done.has(card.i)) return
      done.add(card.i)
      emit({ type: 'card', ...local(card) })
    }, signal)
    if (!done.size) throw new AiError('AI_EMPTY', 'AI javobi töliq kelmadi — qaytadan urinib köring.')
    log?.info({ model: final.model, kind: o.kind, cards: done.size, usage: final.usage }, 'ai cards done')
    return { filled: done.size }
  }

  /**
   * The spoken script of a finished deck («AI taqdimotchi»). Emits { type: 'narration', slide, say }
   * per slide. `o.slides` carry the anchors read from the rendered pages.
   */
  async function narrate(o, { emit, signal }) {
    const local = localize(o.lang)
    const done = new Set()
    // ~2.5 tokens per word, a little JSON around it, room for thinking
    const [, maxWords] = { short: [0, 45], normal: [0, 85], long: [0, 140] }[o.length] ?? [0, 85]
    const maxTokens = Math.min(64_000, 4000 + o.slides.length * Math.round(maxWords * 4.2))
    const final = await streamCall({ system: narrateSystem(o.length), user: narratePrompt(o), maxTokens }, (line) => {
      const slide = cleanNarration(parseLine(line), o.slides)
      if (!slide || done.has(slide.slide)) return
      done.add(slide.slide)
      emit({ type: 'narration', slide: slide.slide, say: slide.say.map((p) => ({ ...p, text: local(p.text) })) })
    }, signal)
    if (done.size < Math.max(1, Math.ceil(o.slides.length * 0.5))) throw new AiError('AI_EMPTY', 'AI javobi töliq kelmadi — qaytadan urinib köring.')
    log?.info({ model: final.model, slides: done.size, of: o.slides.length, usage: final.usage }, 'ai narrate done')
    return { slides: done.size }
  }

  /**
   * «Qöl yozuvi → Word»: reads photos of handwritten pages. Emits { type: 'block', block } per
   * document block as it is read, and resolves with the title and language the model found.
   * Always the strongest vision model (cfg.ocrModel), whatever the decks are written with.
   */
  async function handwriting({ images, mode, note }, { emit, signal }) {
    let blocks = 0
    let unsure = 0
    let end = null
    const reader = jsonLineReader((json) => {
      const block = cleanBlock(json)
      if (!block) return
      if (block.t === 'end') return void (end ??= block)
      if (block.t !== 'page') {
        blocks++
        unsure += unsureCount(block)
      }
      emit({ type: 'block', block })
    })
    const model = cfg.ocrModel || cfg.model
    // ~1.5k words a notebook page at most ≈ 4k tokens, plus room for thinking
    const params = {
      model,
      max_tokens: Math.min(64_000, 8000 + images.length * 6000),
      system: HW_SYSTEM,
      output_config: { effort: cfg.ocrEffort || cfg.effort },
      messages: [{ role: 'user', content: hwContent({ images, mode, note }) }],
    }
    const stream = FALLBACK_MODELS.test(model)
      ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
      : client.messages.stream(params, { signal })
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') reader.push(event.delta.text)
    }
    reader.end()
    const final = await stream.finalMessage()
    if (final.stop_reason === 'refusal') throw new AiError('AI_REFUSED', 'Bu rasmlarni öqib bölmadi.')
    if (!blocks) throw new AiError('AI_EMPTY', 'Rasmda öqiladigan qöl yozuvi topilmadi — sahifani yaqinroqdan, yorug joyda suratga oling.')
    log?.info({ model: final.model, pages: images.length, blocks, unsure, stop: final.stop_reason, usage: final.usage }, 'ai handwriting done')
    return { blocks, unsure, title: end?.title ?? '', lang: end?.lang ?? '' }
  }

  /**
   * «Test yaratiş»: writes `count` questions. Emits { type: 'phase', phase } — 'write' when the first words
   * come, 'more' when a round starts for missing questions — and { type: 'question', index, question } per
   * question as it is written; a second round asks for what the first one left out. Resolves with
   * { questions, title, subject }. The model is cfg.quizModel (the strongest by default): a wrong key
   * in a real exam is worse than a slower test.
   */
  async function quiz({ topic, subject, source, sourceName, count, options, level, lang }, { emit, signal }) {
    const local = localize(lang)
    const questions = []
    const seen = new Set()
    let end = null
    const model = cfg.quizModel || cfg.model
    for (let round = 0; round < 3 && questions.length < count; round++) {
      const want = count - questions.length
      if (round) emit({ type: 'phase', phase: 'more' })
      let writing = round > 0
      const reader = jsonLineReader((json) => {
        if (json.end) return void (end ??= cleanEnd(local(json)))
        if (questions.length >= count) return
        const question = cleanQuestion(local(json), options)
        if (!question) return log?.warn({ line: JSON.stringify(json).slice(0, 200) }, 'ai quiz: question dropped')
        const key = question.q.toLowerCase()
        if (seen.has(key)) return
        seen.add(key)
        questions.push(question)
        emit({ type: 'question', index: questions.length - 1, question })
      })
      const params = {
        model,
        // ~170 tokens a question + room for checking the key
        max_tokens: Math.min(64_000, 4000 + want * 450),
        system: QUIZ_SYSTEM,
        output_config: { effort: cfg.quizEffort || cfg.effort },
        messages: [{ role: 'user', content: quizPrompt({ topic, subject, source, sourceName, count: want, options, level, lang, avoid: round ? questions.map((x) => x.q.slice(0, 160)) : [] }) }],
      }
      const stream = FALLBACK_MODELS.test(model)
        ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
        : client.messages.stream(params, { signal })
      for await (const event of stream) {
        if (event.type !== 'content_block_delta' || event.delta?.type !== 'text_delta') continue
        if (!writing) emit({ type: 'phase', phase: 'write' })
        writing = true
        reader.push(event.delta.text)
      }
      reader.end()
      const final = await stream.finalMessage()
      log?.info({ model: final.model, round, want, got: questions.length, stop: final.stop_reason, usage: final.usage }, 'ai quiz round')
      if (final.stop_reason === 'refusal') throw new AiError('AI_REFUSED', 'Bu mavzuda test tuzib bölmadi.')
    }
    // a test with most of its questions is still a test; far fewer means the material was too thin
    if (questions.length < Math.max(3, Math.ceil(count * 0.8))) {
      throw new AiError('AI_EMPTY', 'Bu material böyiça yetarliça savol tuzib bölmadi — mavzuni aniqroq yozing yoki kattaroq fayl tanlang.')
    }
    return { questions, title: end?.title ?? '', subject: end?.subject ?? '' }
  }

  return { deck: tag('deck', deck), brief: tag('brief', brief), doc: tag('doc', doc), cards: tag('cards', cards), narrate: tag('narrate', narrate), handwriting: tag('handwriting', handwriting), quiz: tag('quiz', quiz), model: cfg.model }
}
