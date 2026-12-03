import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight, Sparkle, Shuffle, Minus, Plus, ListNumbers, Stack, Translate, Lightbulb, X, PresentationChart,
  BookOpenText, ClipboardText, Briefcase, CheckCircle, CircleNotch, ArrowClockwise, UsersThree, MagicWand, ShieldCheck, FilePdf, FileDoc, FilePpt, FileText,
} from '@phosphor-icons/react'
import Slide from '../editor/Slide.jsx'
import { getTemplate, sampleDeck, templatesFor } from '../editor/templates.js'
import { GROUPS } from '../editor/studio.js'
import { fitDeck } from '../editor/quality.js'
import { CoinIcon } from '../components/Coins.jsx'
import { ACTION_BY_TYPE, COIN_COSTS, aiDeck, analyzeBrief, refundCoins, spendCoins } from '../coins.js'
import { ApiError } from '../api.js'
import { blueprintOf, fileDeck, planDeck, planSplit, PLAN_FIXED, PLAN_MAX } from '../blueprints.js'
import { loadDocProfile } from '../profile.js'
import { t, tr } from '../i18n/index.js'
import { DeckLangPicker, buildIn, deckLangs, defaultDeckLang, fallbackOf } from './DeckLang.jsx'
import GenerateOverlay from './GenerateOverlay.jsx'
import FileSource, { PrivateNote, docMeta } from './FileSource.jsx'
import { originality, sourcePhrases } from './originality.js'
import { BRIEF_MAX, ROLES, checkCount, guessRole } from './briefSource.js'
import { keepImages, withAiImage } from '../editor/aiImage.js'
import { useNoReload } from '../lib/reloadGuard.js'
import './aideck.css'

const SLIDES_MIN = 5
const SLIDES_MAX = 30
const TOPIC_MAX = 300
// the design picked last time (premium collection first in the picker)
const TPL_KEY = 'qalam.aideck.template'
const DEFAULT_TPL = 'executive' // premium, suits business and study topics alike
// «AI dizayn»: no template — the AI designs the deck for its topic (shared/aiDesign.js); the default
const AI_DESIGN = 'ai-auto' // ('ai' alone is a studio design's id)
const savedTemplate = () => {
  try {
    const id = localStorage.getItem(TPL_KEY)
    return id === AI_DESIGN || (id && templatesFor('Prezentatsiya').some((x) => x.id === id)) ? id : AI_DESIGN
  } catch {
    return AI_DESIGN
  }
}
const ORIGINAL_KEY = 'qalam.aideck.original'
const savedOriginal = () => {
  try {
    return localStorage.getItem(ORIGINAL_KEY) !== '0'
  } catch {
    return true
  }
}
// a brief, its proposal and material: up to four files make one deck
const FILES_MAX = 4
const FILE_ICONS = { pdf: FilePdf, docx: FileDoc, pptx: FilePpt }
let fileSeq = 0

/** Several material files → one document (each file's name opens its part) for the plan. */
function mergeDocs(docs) {
  if (docs.length <= 1) return docs[0] ?? null
  return {
    name: docs.map((d) => d.name).join(' + '),
    title: docs[0].title,
    words: docs.reduce((a, d) => a + d.words, 0),
    blocks: docs.flatMap((d) => [{ kind: 'h', level: 1, text: d.title || d.name }, ...d.blocks.map((b) => (b.kind === 'h' ? { ...b, level: (b.level || 1) + 1 } : b))]),
  }
}

const FAMILIES = ['all', ...GROUPS]

/** A design thumbnail drawn once it scrolls near view (fifty live pages would load fifty font pairs). */
function DesignThumb({ tpl }) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (seen || !ref.current) return
    if (typeof IntersectionObserver !== 'function') return setSeen(true)
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: '0px 300px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [seen])
  const page = seen ? sampleDeck(tpl, 1)[0] : null
  return (
    <span className="ad-design-thumb" ref={ref} style={seen ? undefined : { background: tpl.theme.bg }}>
      {page && <Slide slide={page} theme={tpl.theme} index={0} preview />}
      {tpl.premium && <span className="ad-design-pro">{t('tpl.premium')}</span>}
    </span>
  )
}

/** Design picker: the collection by family, then (on request) every other presentation template. */
function DesignPicker({ value, onChange }) {
  const all = templatesFor('Prezentatsiya')
  const [family, setFamily] = useState('all')
  const premium = all.filter((x) => x.premium && (family === 'all' || x.group === family))
  const rest = all.filter((x) => !x.premium)
  const [more, setMore] = useState(false)
  const picked = all.find((x) => x.id === value)
  // the collection; a design picked before stays in front when the family filter hides it
  const list = more ? [...premium, ...rest] : picked && !premium.includes(picked) ? [picked, ...premium] : premium
  const strip = useRef(null)
  useEffect(() => {
    strip.current?.querySelector('.ad-design.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [])
  return (
    <div className="ad-designs-wrap">
      <div className="ad-families" role="tablist" aria-label={t('ad.design')}>
        {FAMILIES.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={family === f} className={family === f ? 'on' : ''} onClick={() => { setFamily(f); strip.current?.scrollTo({ left: 0 }) }}>
            {t(`ad.family.${f}`)}
          </button>
        ))}
      </div>
      <div className="ad-designs" role="radiogroup" aria-label={t('ad.design')} ref={strip}>
        <button type="button" role="radio" aria-checked={value === AI_DESIGN} className={`ad-design ad-design-ai${value === AI_DESIGN ? ' on' : ''}`} onClick={() => onChange(AI_DESIGN)}>
          <span className="ad-design-thumb ad-ai-thumb" aria-hidden="true">
            <span className="ad-ai-orb o1" />
            <span className="ad-ai-orb o2" />
            <span className="ad-ai-orb o3" />
            <span className="ad-ai-mark">
              <MagicWand size={22} weight="duotone" />
            </span>
            <span className="ad-design-pro">AI</span>
          </span>
          <span className="ad-design-name">{t('ad.aiDesign')}</span>
        </button>
        {list.map((tpl) => (
          <button key={tpl.id} type="button" role="radio" aria-checked={tpl.id === value} className={`ad-design${tpl.id === value ? ' on' : ''}`} onClick={() => onChange(tpl.id)}>
            <DesignThumb tpl={tpl} />
            <span className="ad-design-name">{tpl.name}</span>
          </button>
        ))}
      </div>
      {!more && rest.length > 0 && (
        <button type="button" className="ad-design-more" onClick={() => setMore(true)}>
          {t('ad.designAll')} <span>+{rest.length}</span>
        </button>
      )}
    </div>
  )
}
const PLAN_NUMS = Array.from({ length: PLAN_MAX }, (_, i) => i + 1)
// one soft colour per plan item, cycling (lime first — the brand)
const HUES = ['#c6f432', '#b9a7fb', '#fbbf8c', '#8fd3f4', '#f9a8d4', '#86efac']

const minSlides = (plans) => plans + PLAN_FIXED
// what the AI may read of a file (the server takes up to 150 000 characters)
const SOURCE_MAX = 150_000

/** A document read in the browser → plain text with "#" headings, cut at a paragraph if it is long. */
function docText(doc) {
  let out = ''
  for (const b of doc.blocks) {
    const line = b.kind === 'h' ? `${'#'.repeat(Math.min(3, b.level || 2))} ${b.text}` : b.text
    if (out.length + line.length + 2 > SOURCE_MAX) break
    out += `${line}\n\n`
  }
  return out.trim()
}
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/** Texts that must share `max` characters: short ones stay whole, the long ones split the rest. */
function shareTexts(items, max) {
  const order = items.map((x, i) => [x.text.length, i]).sort((a, b) => a[0] - b[0])
  let left = max
  const cut = new Array(items.length)
  order.forEach(([len, i], k) => {
    const share = Math.floor(left / (order.length - k))
    const take = Math.min(len, share)
    // cut at a paragraph where there is one
    const t0 = items[i].text.slice(0, take)
    const at = take < len ? t0.lastIndexOf('\n\n') : -1
    cut[i] = { ...items[i], text: (at > take * 0.6 ? t0.slice(0, at) : t0).trim() }
    left -= cut[i].text.length
  })
  return cut.filter((x) => x.text.length >= 50)
}

/** "Brifga moslik: 7/8 talab bajarildi · [ ] içidagi joylarni özingiz töldiring" */
function checkNote(items) {
  const { ok, n, todo } = checkCount(items)
  return [t('fs.brief.check', { ok, n }), todo ? t('fs.brief.checkTodo') : null].filter(Boolean).join(' · ')
}

/** Live outline: one mini slide per slide, coloured by section, plus the plan legend. */
function Structure({ plans, slides, lang }) {
  const split = planSplit(plans, slides)
  const strip = [
    { k: 'cover' },
    { k: 'agenda' },
    ...split.flatMap((n, i) => Array.from({ length: n }, (_, j) => ({ k: 'plan', i, first: j === 0 }))),
    { k: 'summary' },
    { k: 'thanks' },
  ]
  return (
    <>
      <div className="ad-strip" key={`${plans}-${slides}`}>
        {strip.map((s, n) => (
          <div
            key={n}
            className={`ad-mini ${s.k} ${s.first ? 'first' : ''}`}
            style={{ '--i': n, '--hue': s.k === 'plan' ? HUES[s.i % HUES.length] : undefined }}
            title={s.k === 'plan' ? t('ad.planItem', { n: s.i + 1 }) : t(`ad.${s.k}`)}
          >
            <span className="ad-mini-n">{n + 1}</span>
            {s.k === 'cover' || s.k === 'thanks' ? (
              <span className="ad-mini-cover">
                <i />
                <i />
              </span>
            ) : (
              <span className="ad-mini-lines">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        ))}
      </div>

      <ol className="ad-legend">
        <li className="fixed">
          <span className="ad-dot dark" /> {t('ad.cover')} · {t('ad.agenda')}
          <b>2</b>
        </li>
        {split.map((n, i) => (
          <li key={i} style={{ '--i': i }}>
            <span className="ad-dot" style={{ background: HUES[i % HUES.length] }} />
            {t('ad.planItem', { n: i + 1 })}
            <span className="ad-bar">
              <span style={{ width: `${(n / Math.max(...split)) * 100}%`, background: HUES[i % HUES.length] }} />
            </span>
            <b>{n}</b>
          </li>
        ))}
        <li className="fixed">
          <span className="ad-dot dark" /> {t('ad.summary')} · {t('ad.thanks')}
          <b>2</b>
        </li>
      </ol>

      <div className="ad-sum">
        <span>
          <Stack size={14} weight="bold" /> {t('ad.slidesN', { n: slides })}
        </span>
        <span>
          <ListNumbers size={14} weight="bold" /> {t('ad.plansN', { n: plans })}
        </span>
        <span>
          <Translate size={14} weight="bold" /> {lang.name}
        </span>
      </div>
    </>
  )
}

const ROLE_ICONS = { material: BookOpenText, brief: ClipboardText, proposal: Briefcase }

/** "Bu fayl nima?" — the content to retell, the task to fulfil, or a project to present. */
function RolePicker({ value, onChange, hasFile }) {
  return (
    <div className="ad-role">
      <span className="ad-role-label" id="ad-role">{t(hasFile ? 'fs.roleLabel' : 'fs.roleLabelPre')}</span>
      <div className="ad-role-opts" role="radiogroup" aria-labelledby="ad-role">
        {ROLES.map((r) => {
          const Icon = ROLE_ICONS[r]
          return (
            <button key={r} type="button" role="radio" aria-checked={value === r} className={value === r ? 'on' : ''} onClick={() => onChange(r)}>
              <Icon size={15} weight={value === r ? 'fill' : 'duotone'} /> {t(`fs.role.${r}`)}
            </button>
          )
        })}
      </div>
      <p className="ad-hint">{t(`fs.roleHint.${value}`)}</p>
    </div>
  )
}

/** What the AI read in a brief: the task, a topic to pick, the sections and the requirements. */
function BriefCard({ brief, role, topic, onTopic, onRetry }) {
  if (!brief) return null
  if (brief.status === 'busy') {
    return (
      <div className="ad-brief busy" aria-live="polite">
        <CircleNotch size={16} weight="bold" className="fs-spin" /> {t(role === 'proposal' ? 'fs.brief.busyProposal' : 'fs.brief.busy')}
      </div>
    )
  }
  if (brief.status === 'error') {
    return (
      <div className="ad-brief failed" aria-live="polite">
        <span>{t('fs.brief.failed')}</span>
        {!brief.off && (
          <button type="button" className="ad-brief-retry" onClick={onRetry}>
            <ArrowClockwise size={13} weight="bold" /> {t('fs.brief.retry')}
          </button>
        )}
      </div>
    )
  }
  const d = brief.data
  const choose = !d.topic && d.topics.length > 0
  return (
    <div className="ad-brief" aria-live="polite">
      <div className="ad-brief-head">
        <ClipboardText size={17} weight="duotone" />
        <b>{t(role === 'proposal' ? 'fs.brief.titleProposal' : 'fs.brief.title')}</b>
        <span className="ad-brief-free">{t('fs.brief.free')}</span>
      </div>
      {d.summary && <p className="ad-brief-sum">{d.summary}</p>}
      {choose && (
        <div className="ad-brief-block">
          <span className="ad-brief-k">{t('fs.brief.pickTopic')}</span>
          <div className="ad-brief-topics">
            {d.topics.map((x, i) => (
              <button key={x} type="button" className={`ad-idea${topic === x ? ' on' : ''}`} style={{ '--i': i }} onClick={() => onTopic(x)}>
                {x}
              </button>
            ))}
          </div>
        </div>
      )}
      {d.outline.length > 0 && (
        <div className="ad-brief-block">
          <span className="ad-brief-k">{t('fs.brief.sections')}</span>
          <ol className="ad-brief-outline">
            {d.outline.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        </div>
      )}
      {d.needs.length > 0 && (
        <div className="ad-brief-block">
          <span className="ad-brief-k">{t('fs.brief.needs')}</span>
          <ul className="ad-brief-needs">
            {d.needs.map((x, i) => (
              <li key={i}>
                <CheckCircle size={14} weight="fill" /> {x}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(d.audience || d.slides) && (
        <p className="ad-brief-meta">
          {d.audience && (
            <span>
              <UsersThree size={13} weight="bold" /> {d.audience}
            </span>
          )}
          {d.slides && (
            <span>
              <Stack size={13} weight="bold" /> {t('fs.brief.slidesSet', { n: d.slides })}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

export default function AiDeckView({ initialTopic = '', onCreate, notify }) {
  const langs = useMemo(deckLangs, [])
  const bp = blueprintOf('Prezentatsiya')
  const ideas = useMemo(() => bp.examples, [bp])
  const [topic, setTopic] = useState(initialTopic)
  const [plans, setPlans] = useState(4)
  const [slides, setSlides] = useState(10)
  const [lang, setLang] = useState(defaultDeckLang)
  const [tplId, setTplId] = useState(savedTemplate)
  const pickTemplate = (id) => {
    setTplId(id)
    try {
      localStorage.setItem(TPL_KEY, id)
    } catch {
      /* the choice just isn't remembered */
    }
  }
  const [gen, setGen] = useState(null)
  const [ideaPage, setIdeaPage] = useState(0)
  const [bumped, setBumped] = useState(0)
  const [paying, setPaying] = useState(false)
  useNoReload(Boolean(gen) || paying)
  const area = useRef(null)
  const topicBox = useRef(null)
  const stop = useRef(null) // aborts the AI stream

  // documents to build from (a brief, its proposal, material): read in the browser, only their text
  // kept in memory until the deck is made. Each file has its role: material · brief · proposal.
  const [files, setFiles] = useState([]) // [{ id, doc, role, guessed }]
  const doc = files[0]?.doc ?? null
  // the role the next file gets: picked by the user, or (untouched) a guess from the file's words
  const [role, setRole] = useState('material')
  const roleSet = useRef(false)
  // the AI's reading of the brief / proposal (all files together):
  // { status: 'busy', key } · { status: 'done', data, key } · { status: 'error', off, key }
  const [brief, setBrief] = useState(null)
  const briefRun = useRef(0)
  const filesKey = files.map((f) => `${f.id}:${f.role}`).join('|')
  const briefMode = files.some((f) => f.role !== 'material')
  const materialDoc = useMemo(() => mergeDocs(files.filter((f) => f.role === 'material').map((f) => f.doc)), [filesKey])
  const fileOutline = useMemo(() => (materialDoc ? fileDeck(materialDoc, { slides: SLIDES_MAX }, loadDocProfile()).outline : null), [materialDoc])
  const briefOutline = briefMode && brief?.status === 'done' && brief.key === filesKey && brief.data.outline.length ? brief.data.outline.slice(0, PLAN_MAX) : null
  // the plan points: the material's sections, or the sections the brief (with its proposal) asks for
  const planOutline = files.length ? (briefMode ? briefOutline : fileOutline) : null
  const planCount = planOutline ? planOutline.length : plans
  const [original, setOriginal] = useState(savedOriginal)
  const pickOriginal = (v) => {
    setOriginal(v)
    try {
      localStorage.setItem(ORIGINAL_KEY, v ? '1' : '0')
    } catch {
      /* not remembered */
    }
  }

  const takeDoc = (d) => {
    briefRun.current++ // a reading still on its way is for the old set of files
    if (!d) {
      setFiles([])
      setBrief(null)
      return
    }
    if (files.length >= FILES_MAX) return notify?.(t('fs.tooMany', { n: FILES_MAX }))
    // the role picked for this upload; untouched, a confident guess from the file's words wins
    const guess = guessRole(d)
    const r = roleSet.current ? role : guess !== 'material' ? guess : role
    setFiles((xs) => [...xs, { id: ++fileSeq, doc: d, role: r, guessed: !roleSet.current }])
    setBrief(null)
    // what usually comes next: after the brief its proposal, then material
    roleSet.current = false
    setRole(r === 'brief' ? 'proposal' : 'material')
  }
  const dropFile = (id) => {
    briefRun.current++
    setFiles((xs) => xs.filter((f) => f.id !== id))
    setBrief(null)
  }
  const setFileRole = (id, r) => {
    briefRun.current++
    setFiles((xs) => xs.map((f) => (f.id === id ? { ...f, role: r, guessed: false } : f)))
    setBrief(null)
  }
  const pickRole = (r) => {
    roleSet.current = true
    setRole(r)
  }

  /** Free: a small model reads the brief (with its proposal and material), then its topic, slide count and sections fill the form. */
  async function readBrief() {
    if (!files.length) return
    const run = ++briefRun.current
    const key = filesKey
    setBrief({ status: 'busy', key })
    try {
      // one file keeps the short request (and the kind check); several are read together, sharing the limit
      const one = files.length === 1 ? files[0] : null
      const data = one
        ? await analyzeBrief(docText(one.doc).slice(0, BRIEF_MAX), lang)
        : await analyzeBrief(null, lang, { docs: shareTexts(files.map((f) => ({ name: f.doc.fileName || f.doc.name || 'file', text: docText(f.doc), role: f.role })), BRIEF_MAX) })
      if (run !== briefRun.current) return
      if (one && one.guessed && data.kind !== one.role) {
        // the AI saw it differently from the first guess: follow it (the user can still switch)
        setFiles((xs) => xs.map((f) => (f.id === one.id ? { ...f, role: data.kind } : f)))
        if (data.kind === 'material') {
          setBrief(null)
          notify?.(t('fs.brief.isMaterial'))
          return
        }
        briefRun.current++
      }
      setBrief({ status: 'done', data, key: one && one.guessed && data.kind !== one.role ? `${one.id}:${data.kind}` : key })
      if (data.slides) setSlides(clamp(data.slides, SLIDES_MIN, SLIDES_MAX))
      if (data.topic) setTopic((cur) => (cur.trim() ? cur : data.topic.slice(0, TOPIC_MAX)))
    } catch (err) {
      if (run !== briefRun.current) return
      setBrief({ status: 'error', off: err?.code === 'AI_OFF', key })
    }
  }
  useEffect(() => {
    if (briefMode && (!brief || (brief.key !== filesKey && brief.status !== 'busy'))) readBrief()
  }, [briefMode, brief, filesKey])

  const action = doc ? 'prezentatsiya-fayl' : ACTION_BY_TYPE.Prezentatsiya
  const cost = COIN_COSTS[action]?.cost
  const low = minSlides(planCount)
  const text = topic.trim()
  useEffect(() => {
    if (slides < low) setSlides(low)
  }, [low, slides])
  const curLang = langs.find((l) => l.id === lang) ?? langs[0]
  const shownIdeas = [0, 1, 2].map((k) => ideas[(ideaPage * 3 + k) % ideas.length])

  // the field grows with the text
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [topic])

  useEffect(() => {
    if (initialTopic) area.current?.focus()
  }, [initialTopic])

  const pickPlans = (n) => {
    setPlans(n)
    if (slides < minSlides(n)) {
      setSlides(minSlides(n))
      setBumped((b) => b + 1)
    }
  }
  const pickSlides = (n) => setSlides(clamp(n, low, SLIDES_MAX))

  const submit = async (e) => {
    e?.preventDefault()
    if (paying) return
    if (briefMode && brief?.status === 'busy') {
      notify?.(t('fs.brief.wait'))
      return
    }
    if (!text && !doc) {
      topicBox.current?.animate?.(
        [{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }],
        { duration: 380, easing: 'ease-out' },
      )
      area.current?.focus()
      notify?.(t('ad.needTopic'))
      return
    }
    // the AI writes on the server (and charges there); the in-browser builder stays for when it is off
    if (await writeWithAi()) return
    // pay first; when coins are short the coin shop opens and nothing is created
    setPaying(true)
    let paid = null
    try {
      paid = action ? await spendCoins(action, { topic: text }) : {}
      if (!paid) return
    } catch (err) {
      notify?.(err.message)
      return
    } finally {
      setPaying(false)
    }
    try {
      const out = await buildIn(lang, () =>
        materialDoc && !briefMode
          ? fileDeck(materialDoc, { slides, topic: text }, loadDocProfile())
          : planDeck(text || brief?.data?.topic || doc?.title || doc?.name, { plans: planCount, slides }, loadDocProfile()),
      )
      setGen({ out, paid, topic: text || out.slides[0]?.title || doc.name, lang, fromFile: Boolean(doc) && !briefMode })
      takeDoc(null) // the document's text is no longer needed: drop it
    } catch (err) {
      if (paid.ref) refundCoins(paid.ref)
      notify?.(t('hx.createFailed'))
      throw err
    }
  }
  /**
   * Claude writes the deck; slides appear in the overlay as they arrive. Returns false only when the
   * AI is not connected (AI_OFF), so the caller falls back to the sample builder.
   */
  async function writeWithAi() {
    const usePlans = Math.min(PLAN_MAX, Math.max(1, planCount))
    const total = Math.max(slides, minSlides(usePlans))
    // files: only their text goes to the AI (not the files), and the page forgets it afterwards
    const needs = (briefMode && brief?.status === 'done' ? brief.data.needs : []).map((x) => String(x).slice(0, 200))
    const outline = (planOutline ?? []).slice(0, PLAN_MAX).map((x) => String(x).slice(0, 120))
    const nameOf = (d) => (d.fileName || d.name || 'file').slice(0, 200)
    const one = files.length === 1 ? files[0] : null
    const source = one
      ? {
          name: nameOf(one.doc),
          text: docText(one.doc),
          outline,
          ...(briefMode ? { role: one.role } : {}),
          ...(needs.length ? { needs } : {}),
        }
      : null
    const sources = files.length > 1 ? shareTexts(files.map((f) => ({ name: nameOf(f.doc), text: docText(f.doc), role: f.role })), SOURCE_MAX) : null
    // the documents' own phrases, to measure afterwards how much of the deck is its own wording
    const phrases = original && files.length ? sourcePhrases((sources ?? [source]).map((x) => x.text)) : null
    const aiDesign = tplId === AI_DESIGN
    const title = text || brief?.data?.topic || doc?.title || doc?.name || ''

    const ctl = new AbortController()
    stop.current = ctl
    setPaying(true)
    let failed = false
    const patch = (fn) => setGen((g) => (g?.live ? fn(g) : g))
    try {
      const ran = await aiDeck(
        {
          topic: text,
          plans: usePlans,
          slides: total,
          lang,
          ...(source ? { source } : {}),
          ...(sources ? { sources, ...(outline.length ? { outline } : {}), ...(needs.length ? { needs } : {}) } : {}),
          ...(aiDesign ? { design: 'ai' } : { prefer: getTemplate(tplId)?.prefer ?? [], script: getTemplate(tplId)?.script ?? null }),
          original,
        },
        {
          signal: ctl.signal,
          onEvent: (ev) => {
            if (ev.type === 'start') {
              setPaying(false)
              setGen({ live: { outline: null, written: 0, done: false }, slides: [], total, topic: title, named: Boolean(text), lang, design: null, aiDesign })
              // the pieces that open the finished deck, fetched now rather than at the very end
              import('../newDeck.js').catch(() => {})
              import('../editor/EditorPage.jsx').catch(() => {})
              takeDoc(null) // the documents' text is no longer needed: drop it
            } else if (ev.type === 'design') patch((g) => ({ ...g, design: ev.id }))
            else if (ev.type === 'outline') patch((g) => ({ ...g, live: { ...g.live, outline: ev.items } }))
            else if (ev.type === 'slide')
              patch((g) => {
                const list = [...g.slides]
                list[ev.index] = keepImages({ ...ev.slide, elements: [] }, list[ev.index])
                return { ...g, slides: list, live: { ...g.live, written: list.filter(Boolean).length } }
              })
            else if (ev.type === 'image')
              patch((g) => {
                const list = [...g.slides]
                list[ev.index] = withAiImage(list[ev.index], ev)
                return { ...g, slides: list }
              })
            else if (ev.type === 'check') patch((g) => ({ ...g, check: ev.items }))
            else if (ev.type === 'done')
              patch((g) => {
                const done = g.slides.filter(Boolean)
                return { ...g, total: done.length, own: phrases ? originality(done, phrases) : null, live: { ...g.live, done: true } }
              })
            else if (ev.type === 'error') {
              failed = true
              setGen(null)
              notify?.(ev.message || t('hx.createFailed'))
            }
          },
        },
      )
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
      setPaying(false)
      if (stop.current === ctl) stop.current = null
    }
  }

  const tpl = getTemplate(tplId)
  // the deck's own design once the AI sent it; until then (or with a template off) a neutral one
  const baseTpl = tplId === AI_DESIGN ? DEFAULT_TPL : tplId
  const genTpl = getTemplate(gen?.design ?? baseTpl)

  const lowPct = ((low - SLIDES_MIN) / (SLIDES_MAX - SLIDES_MIN)) * 100
  const valPct = ((slides - SLIDES_MIN) / (SLIDES_MAX - SLIDES_MIN)) * 100

  return (
    <div className="ad">
      <section className="ad-scene">
        <div className="ad-bg" aria-hidden="true">
          <span className="ad-aurora a1" />
          <span className="ad-aurora a2" />
          <span className="ad-aurora a3" />
          <span className="ad-grid" />
        </div>

        <header className="ad-head">
          <span className="ad-eyebrow">
            <span className="ad-eyebrow-ic">
              <Sparkle size={12} weight="fill" />
            </span>
            {t('ad.eyebrow')}
          </span>
          <h1 className="ad-title">{tr('ad.title')}</h1>
          <p className="ad-sub">{t('ad.sub')}</p>
        </header>

        <form className="ad-studio" onSubmit={submit}>
          {/* ───── Settings ───── */}
          <div className="ad-form">
            <div className={`ad-field ad-topic ${text ? 'filled' : ''}`} ref={topicBox}>
              <div className="ad-label">
                <span className="ad-step">01</span>
                <label htmlFor="ad-topic">{t('ad.topic')}</label>
                <span className="ad-count">
                  {topic.length}/{TOPIC_MAX}
                </span>
              </div>
              <div className="ad-input">
                <Sparkle size={20} weight="fill" className="ad-input-ic" />
                <textarea
                  id="ad-topic"
                  ref={area}
                  rows={2}
                  value={topic}
                  maxLength={TOPIC_MAX}
                  placeholder={t('ad.topicPh')}
                  onChange={(e) => setTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e)
                  }}
                  spellCheck={false}
                />
                {topic && (
                  <button type="button" className="ad-clear" onClick={() => { setTopic(''); area.current?.focus() }} aria-label={t('hx.clear')}>
                    <X size={13} weight="bold" />
                  </button>
                )}
              </div>
              <div className="ad-ideas">
                <span className="ad-ideas-label">
                  <Lightbulb size={14} weight="duotone" /> {t('ad.ideas')}
                </span>
                <div className="ad-ideas-row" key={ideaPage}>
                  {shownIdeas.map((idea, i) => (
                    <button key={idea} type="button" className="ad-idea" style={{ '--i': i }} onClick={() => { setTopic(idea); area.current?.focus() }}>
                      {idea}
                    </button>
                  ))}
                </div>
                <button type="button" className="ad-shuffle" onClick={() => setIdeaPage((p) => p + 1)} aria-label={t('hx.otherIdeas')} title={t('hx.otherIdeas')}>
                  <Shuffle size={15} weight="bold" />
                </button>
              </div>
              <p className="ad-hint">{briefMode ? t('fs.brief.topicHint') : doc ? t('fs.topicOptional') : t('ad.topicHint')}</p>
              <div className="ad-file">
                {files.length > 0 && (
                  <ul className="ad-files">
                    {files.map((f) => {
                      const Icon = FILE_ICONS[f.doc.ext] ?? FileText
                      return (
                        <li key={f.id} className={`ad-file-row r-${f.role}`}>
                          <span className="ad-file-ic">
                            <Icon size={20} weight="duotone" />
                          </span>
                          <span className="ad-file-text">
                            <b title={f.doc.fileName}>{f.doc.fileName || f.doc.name}</b>
                            <small>{docMeta(f.doc)}</small>
                          </span>
                          <span className="ad-file-roles" role="radiogroup" aria-label={t('fs.roleOf')}>
                            {ROLES.map((r) => {
                              const RIcon = ROLE_ICONS[r]
                              return (
                                <button key={r} type="button" role="radio" aria-checked={f.role === r} className={f.role === r ? 'on' : ''} onClick={() => setFileRole(f.id, r)} title={t(`fs.role.${r}`)}>
                                  <RIcon size={13} weight={f.role === r ? 'fill' : 'duotone'} /> <span>{t(`fs.role.${r}`)}</span>
                                </button>
                              )
                            })}
                          </span>
                          <button type="button" className="ad-file-x" onClick={() => dropFile(f.id)} aria-label={t('fs.removeFile')} title={t('fs.removeFile')}>
                            <X size={12} weight="bold" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {files.length < FILES_MAX && (
                  <>
                    <RolePicker value={role} onChange={pickRole} hasFile={files.length > 0} />
                    <FileSource doc={null} onDoc={takeDoc} notify={notify} variant="zone" label={files.length ? t(`fs.zoneMore.${role}`) : role === 'material' ? null : t(`fs.zone.${role}`)} />
                  </>
                )}
                {files.length > 1 && <p className="ad-hint">{t('fs.together')}</p>}
                {briefMode && <BriefCard brief={brief} role={files.some((f) => f.role === 'brief') ? 'brief' : 'proposal'} topic={text} onTopic={(x) => setTopic(x.slice(0, TOPIC_MAX))} onRetry={readBrief} />}
                <PrivateNote />
              </div>
            </div>

            <div className="ad-field">
              <div className="ad-label">
                <span className="ad-step">02</span>
                <span id="ad-plans">{t('ad.plans')}</span>
                <span className="ad-value">{t('ad.plansN', { n: planCount })}</span>
              </div>
              <div className={`ad-plans ${planOutline ? 'locked' : ''}`} role="radiogroup" aria-labelledby="ad-plans" aria-disabled={Boolean(planOutline)}>
                {PLAN_NUMS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={n === planCount}
                    className={`ad-plan ${n === planCount ? 'on' : n < planCount ? 'fill' : ''}`}
                    style={{ '--i': n }}
                    disabled={Boolean(planOutline)}
                    onClick={() => pickPlans(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="ad-hint">{briefOutline ? t('fs.brief.planFrom') : doc && !briefMode ? t('fs.planFromFile') : t('ad.plansHint')}</p>
            </div>

            <div className="ad-row">
              <div className="ad-field">
                <div className="ad-label">
                  <span className="ad-step">03</span>
                  <span id="ad-slides">{t('ad.slides')}</span>
                </div>
                <div className="ad-slides">
                  <button type="button" className="ad-stepbtn" onClick={() => pickSlides(slides - 1)} disabled={slides <= low} aria-label={t('ad.less')}>
                    <Minus size={16} weight="bold" />
                  </button>
                  <span className="ad-big" key={`${slides}-${bumped}`} data-bumped={bumped ? '' : undefined}>
                    {slides}
                  </span>
                  <button type="button" className="ad-stepbtn" onClick={() => pickSlides(slides + 1)} disabled={slides >= SLIDES_MAX} aria-label={t('ad.more')}>
                    <Plus size={16} weight="bold" />
                  </button>
                </div>
                <input
                  type="range"
                  className="ad-range"
                  min={SLIDES_MIN}
                  max={SLIDES_MAX}
                  value={slides}
                  onChange={(e) => pickSlides(Number(e.target.value))}
                  aria-labelledby="ad-slides"
                  style={{ '--low': `${lowPct}%`, '--val': `${valPct}%` }}
                />
                <p className="ad-hint">{t('ad.slidesMin', { n: low })}</p>
              </div>

              <div className="ad-field">
                <div className="ad-label">
                  <span className="ad-step">04</span>
                  <span>{t('ad.lang')}</span>
                  <span className="ad-value">{langs.length}</span>
                </div>
                <DeckLangPicker langs={langs} value={lang} onChange={setLang} />
              </div>
            </div>

            <div className="ad-field">
              <div className="ad-label">
                <span className="ad-step">05</span>
                <span>{t('ad.design')}</span>
                <span className="ad-value">{tplId === AI_DESIGN ? t('ad.aiDesign') : tpl.name}</span>
              </div>
              <DesignPicker value={tplId} onChange={pickTemplate} />
              <p className="ad-hint">{tplId === AI_DESIGN ? t('ad.aiDesignHint') : t('ad.designHint')}</p>
            </div>

            <div className="ad-field">
              <div className="ad-label">
                <span className="ad-step">06</span>
                <span id="ad-original">{t('ad.original')}</span>
              </div>
              <button type="button" role="switch" aria-checked={original} aria-labelledby="ad-original" className={`ad-switch ${original ? 'on' : ''}`} onClick={() => pickOriginal(!original)}>
                <ShieldCheck size={18} weight={original ? 'fill' : 'duotone'} />
                <span className="ad-switch-text">
                  <b>{original ? t('ad.originalOn') : t('ad.originalOff')}</b>
                  <small>{t('ad.originalHint')}</small>
                </span>
                <span className="ad-switch-knob" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* ───── Live structure + create ───── */}
          <aside className="ad-side">
            <div className="ad-side-head">
              <span className="ad-side-ic">
                <PresentationChart size={18} weight="duotone" />
              </span>
              <div>
                <b>{t('ad.structure')}</b>
                <small>{t('ad.liveNote')}</small>
              </div>
              <span className="ad-live" aria-hidden="true" />
            </div>

            <Structure plans={planCount} slides={Math.max(slides, low)} lang={curLang} />

            <button className="ad-go" disabled={paying}>
              <span className="ad-go-label">{paying ? t('ui.wait') : t('ad.go')}</span>
              {cost != null && (
                <span className="ad-go-cost" title={t('hx.coins', { n: cost })}>
                  <CoinIcon size={16} />
                  {cost}
                </span>
              )}
              <span className="ad-go-arrow">
                <ArrowRight size={17} weight="bold" />
              </span>
            </button>
            <p className="ad-after">
              <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}</kbd>
              <kbd>Enter</kbd> · {t('ad.after')}
            </p>
          </aside>
        </form>
      </section>

      {gen?.live && (
        <GenerateOverlay
          topic={gen.topic}
          kind={t('ad.rail')}
          unit={t('bp.unit.slide')}
          outline={[]}
          live={gen.live}
          total={gen.total}
          renderThumb={(i) => (gen.slides[i] ? <Slide slide={gen.slides[i]} theme={genTpl.theme} index={i} preview /> : null)}
          templateName={gen.aiDesign ? t('ad.aiDesign') : genTpl.name}
          note={[gen.check ? checkNote(gen.check) : null, gen.own ? t('ad.originality', { n: gen.own.pct }) : null].filter(Boolean).join(' · ') || null}
          onDone={async () => {
            // pages whose text runs over get a smaller type size (quality.js) before the editor opens
            const { slides } = await fitDeck(gen.slides.filter(Boolean), genTpl.theme).catch(() => ({ slides: gen.slides.filter(Boolean) }))
            // from a file without a typed topic, the deck is named by its cover title, not the file name
            onCreate({ topic: (gen.named ? gen.topic : gen.slides[0]?.title) || gen.topic, templateId: gen.design ?? baseTpl, kind: 'Taqdimot', slides, ai: true, lang: gen.lang })
          }}
          onCancel={() => {
            // the server stops writing and gives the coins back
            stop.current?.abort()
            setGen(null)
            notify?.(t('gn.cancelled'))
          }}
        />
      )}

      {gen && !gen.live && (
        <GenerateOverlay
          topic={gen.topic}
          kind={t('ad.rail')}
          unit={t('bp.unit.slide')}
          outline={gen.out.outline}
          total={gen.out.slides.length}
          renderThumb={(i) => <Slide slide={gen.out.slides[i]} theme={genTpl.theme} preview />}
          templateName={genTpl.name}
          note={gen.fromFile ? t('fs.contentNote') : fallbackOf(gen.lang) ? t('gn.langFallback', { lang: langs.find((l) => l.id === gen.lang)?.name }) : null}
          onDone={() => onCreate({ topic: gen.topic, templateId: baseTpl, kind: 'Taqdimot', slides: gen.out.slides, ai: true, lang: gen.lang })}
          onCancel={() => {
            if (gen.paid?.ref) refundCoins(gen.paid.ref)
            setGen(null)
            notify?.(t('gn.cancelled'))
          }}
        />
      )}
    </div>
  )
}
