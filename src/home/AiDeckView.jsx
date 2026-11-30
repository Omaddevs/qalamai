import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight, Sparkle, Shuffle, Minus, Plus, ListNumbers, Stack, Translate, Lightbulb, X, PresentationChart,
  BookOpenText, ClipboardText, Briefcase, CheckCircle, CircleNotch, ArrowClockwise, UsersThree,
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
import FileSource, { PrivateNote } from './FileSource.jsx'
import { BRIEF_MAX, ROLES, checkCount, guessRole } from './briefSource.js'
import './aideck.css'

const SLIDES_MIN = 5
const SLIDES_MAX = 30
const TOPIC_MAX = 300
// the design picked last time (premium collection first in the picker)
const TPL_KEY = 'qalam.aideck.template'
const DEFAULT_TPL = 'executive' // premium, suits business and study topics alike
const savedTemplate = () => {
  try {
    const id = localStorage.getItem(TPL_KEY)
    return id && templatesFor('Prezentatsiya').some((x) => x.id === id) ? id : DEFAULT_TPL
  } catch {
    return DEFAULT_TPL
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
  const area = useRef(null)
  const topicBox = useRef(null)
  const stop = useRef(null) // aborts the AI stream

  // a document to build from: read in the browser, only its text kept in memory until the deck is made
  const [doc, setDoc] = useState(null)
  // what the file is: material to retell, a brief (the task) or a proposal; a guess until the user picks
  const [role, setRole] = useState('material')
  const roleSet = useRef(false)
  // the AI's reading of a brief: { status: 'busy' } · { status: 'done', data } · { status: 'error', off }
  const [brief, setBrief] = useState(null)
  const briefRun = useRef(0)
  const briefMode = Boolean(doc) && role !== 'material'
  const fileOutline = useMemo(() => (doc ? fileDeck(doc, { slides: SLIDES_MAX }, loadDocProfile()).outline : null), [doc])
  const briefOutline = briefMode && brief?.status === 'done' && brief.data.outline.length ? brief.data.outline.slice(0, PLAN_MAX) : null
  // the plan points: a material file's sections, or the sections a brief asks for
  const planOutline = doc ? (briefMode ? briefOutline : fileOutline) : null
  const planCount = planOutline ? planOutline.length : plans

  const takeDoc = (d) => {
    briefRun.current++ // a reading still on its way is for the old file
    setDoc(d)
    setBrief(null)
    // a kind picked before the upload stays; otherwise a first guess from the file's words
    if (d && !roleSet.current) setRole(guessRole(d))
  }
  const pickRole = (r) => {
    roleSet.current = true
    setRole(r)
  }

  /** Free: a small model reads the brief, then its topic, slide count and sections fill the form. */
  async function readBrief() {
    if (!doc) return
    const run = ++briefRun.current
    setBrief({ status: 'busy' })
    try {
      const data = await analyzeBrief(docText(doc).slice(0, BRIEF_MAX), lang)
      if (run !== briefRun.current) return
      if (!roleSet.current && data.kind !== role) {
        // the AI saw it differently from the first guess: follow it (the user can still switch)
        setRole(data.kind)
        if (data.kind === 'material') {
          setBrief(null)
          notify?.(t('fs.brief.isMaterial'))
          return
        }
      }
      setBrief({ status: 'done', data })
      if (data.slides) setSlides(clamp(data.slides, SLIDES_MIN, SLIDES_MAX))
      if (data.topic) setTopic((cur) => (cur.trim() ? cur : data.topic.slice(0, TOPIC_MAX)))
    } catch (err) {
      if (run !== briefRun.current) return
      setBrief({ status: 'error', off: err?.code === 'AI_OFF' })
    }
  }
  useEffect(() => {
    if (briefMode && !brief) readBrief()
  }, [briefMode, brief, doc])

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
        doc && !briefMode
          ? fileDeck(doc, { slides, topic: text }, loadDocProfile())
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
    // a file: only its text goes to the AI (not the file), and the page forgets it afterwards
    const needs = briefMode && brief?.status === 'done' ? brief.data.needs : []
    const source = doc
      ? {
          name: (doc.name || doc.fileName || 'file').slice(0, 200),
          text: docText(doc),
          outline: (planOutline ?? []).slice(0, PLAN_MAX).map((x) => String(x).slice(0, 120)),
          ...(briefMode ? { role } : {}),
          ...(needs.length ? { needs: needs.map((x) => String(x).slice(0, 200)) } : {}),
        }
      : null
    const title = text || brief?.data?.topic || doc?.title || doc?.name || ''
    const ctl = new AbortController()
    stop.current = ctl
    setPaying(true)
    let failed = false
    const patch = (fn) => setGen((g) => (g?.live ? fn(g) : g))
    try {
      const ran = await aiDeck(
        { topic: text, plans: usePlans, slides: total, lang, source, prefer: getTemplate(tplId)?.prefer ?? [] },
        {
          signal: ctl.signal,
          onEvent: (ev) => {
            if (ev.type === 'start') {
              setPaying(false)
              setGen({ live: { outline: null, written: 0, done: false }, slides: [], total, topic: title, named: Boolean(text), lang })
              takeDoc(null) // the document's text is no longer needed: drop it
            } else if (ev.type === 'outline') patch((g) => ({ ...g, live: { ...g.live, outline: ev.items } }))
            else if (ev.type === 'slide')
              patch((g) => {
                const list = [...g.slides]
                list[ev.index] = { ...ev.slide, elements: [], ...(list[ev.index]?.image ? { image: list[ev.index].image, imageCredit: list[ev.index].imageCredit } : {}) }
                return { ...g, slides: list, live: { ...g.live, written: list.filter(Boolean).length } }
              })
            else if (ev.type === 'image')
              patch((g) => {
                const list = [...g.slides]
                list[ev.index] = { elements: [], ...(list[ev.index] ?? {}), image: ev.image, imageCredit: ev.credit }
                return { ...g, slides: list }
              })
            else if (ev.type === 'check') patch((g) => ({ ...g, check: ev.items }))
            else if (ev.type === 'done') patch((g) => ({ ...g, total: g.slides.filter(Boolean).length, live: { ...g.live, done: true } }))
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
                <RolePicker value={role} onChange={pickRole} hasFile={Boolean(doc)} />
                <FileSource doc={doc} onDoc={takeDoc} notify={notify} variant="zone" label={role === 'material' ? null : t(`fs.zone.${role}`)} />
                {briefMode && <BriefCard brief={brief} role={role} topic={text} onTopic={(x) => setTopic(x.slice(0, TOPIC_MAX))} onRetry={readBrief} />}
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
                <span className="ad-value">{tpl.name}</span>
              </div>
              <DesignPicker value={tplId} onChange={pickTemplate} />
              <p className="ad-hint">{t('ad.designHint')}</p>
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
          renderThumb={(i) => (gen.slides[i] ? <Slide slide={gen.slides[i]} theme={tpl.theme} index={i} preview /> : null)}
          templateName={tpl.name}
          note={gen.check ? checkNote(gen.check) : null}
          onDone={async () => {
            // pages whose text runs over get a smaller type size (quality.js) before the editor opens
            const { slides } = await fitDeck(gen.slides.filter(Boolean), tpl.theme).catch(() => ({ slides: gen.slides.filter(Boolean) }))
            // from a file without a typed topic, the deck is named by its cover title, not the file name
            onCreate({ topic: (gen.named ? gen.topic : gen.slides[0]?.title) || gen.topic, templateId: tplId, kind: 'Taqdimot', slides, ai: true, lang: gen.lang })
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
          renderThumb={(i) => <Slide slide={gen.out.slides[i]} theme={tpl.theme} preview />}
          templateName={tpl.name}
          note={gen.fromFile ? t('fs.contentNote') : fallbackOf(gen.lang) ? t('gn.langFallback', { lang: langs.find((l) => l.id === gen.lang)?.name }) : null}
          onDone={() => onCreate({ topic: gen.topic, templateId: tplId, kind: 'Taqdimot', slides: gen.out.slides, ai: true, lang: gen.lang })}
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
