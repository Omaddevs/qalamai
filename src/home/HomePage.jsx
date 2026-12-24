import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SnowToggle, ThemeToggle } from '../components/ThemeToggle.jsx'
import { lazy } from '../lib/lazy.js'
import ProBadge from '../components/ProBadge.jsx'
// Icons: Phosphor (rounded duotone set) — https://phosphoricons.com
import {
  TextAa, FilePdf, Translate, FileMagnifyingGlass,
  HouseSimple, FolderSimple, Layout, Images, FileText, Bell, CaretLeft, CaretRight, SignOut, SignIn, Plus, MagicWand, Gift, ShieldCheck, Trophy,
} from '@phosphor-icons/react'
import { blueprintOf } from '../blueprints.js'
import { CoinChip } from '../components/Coins.jsx'
import { som } from '../coins.js'
import { APPS, COLORS } from '../data.js'
import { Dropdown, QalamNib, Wordmark } from '../components/ui.jsx'
import { TemplateCard } from '../editor/panels.jsx'
import { TEMPLATES, getTemplate } from '../editor/templates.js'
import { docStyleOf, isDocType, setTypeTemplate } from '../docStyles.js'
import Hero from './Hero.jsx'
import RailSnow from './RailSnow.jsx'
import PhoneSnow from './PhoneSnow.jsx'
import MobileHome, { TabBar, useIsPhone } from './MobileHome.jsx'
import DesignCard from './DesignCard.jsx'
import { initials, loadProfile } from '../profile.js'
import { onSynced } from '../changes.js'
import { apiUrl, currentUser, onUser } from '../api.js'
import { signOut } from '../account.js'
import SyncBadge from '../components/SyncBadge.jsx'
import { DonateButton } from '../components/Donate.jsx'
import { getDonateInfo, openDonate } from '../donate.js'
import { blankDoc, loadDocs, saveDocs } from '../docs.js'
import { CREATE, CatTile, ART, TOOL_ART } from './create.jsx'
import '../editor/editor.css'
import './home.css'
import './mobile-tabs.css'
import { t } from '../i18n/index.js'
import { kindLabel } from '../i18n/kinds.js'
import LangSwitch from '../landing/LangSwitch.jsx'
import { trackView } from '../track.js'
import { onUnread, watchUnread } from '../notifications.js'
import { fridaySeen, promosChanged, useFridayGift } from '../promos.js'
import { inSnowSeason } from '../theme.js'
import { useSantaPrefs } from '../santa/prefs.js'
import { linkedPromo, useMyPromo } from '../promoCodes.js'

// Tabs other than the start screen load their code when first opened.
const ProjectsView = lazy(() => import('./ProjectsView.jsx'))
const TemplatesView = lazy(() => import('./TemplatesView.jsx'))
const ProfileView = lazy(() => import('./ProfileView.jsx'))
const MediaView = lazy(() => import('./MediaView.jsx'))
const FilesStudio = lazy(() => import('../files/FilesStudio.jsx'))
const AlifboView = lazy(() => import('./AlifboView.jsx'))
const CreateSheet = lazy(() => import('./CreateSheet.jsx'))
const NotificationsView = lazy(() => import('./NotificationsView.jsx'))
const AiDeckView = lazy(() => import('./AiDeckView.jsx'))
const OriginalityView = lazy(() => import('./OriginalityView.jsx'))
const PromosView = lazy(() => import('./PromosView.jsx'))
const LeadersView = lazy(() => import('./LeadersView.jsx'))
const FridayGift = lazy(() => import('./FridayGift.jsx'))
const SantaSky = lazy(() => import('../santa/SantaSky.jsx'))
const PromoLinkPop = lazy(() => import('./PromoLinkPop.jsx'))
const TabLoading = () => <div className="page-loading" role="status" aria-busy="true" />

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const RAIL_KEY = 'qalamai.rail.open'

/* The rail's middle: scrolls on short screens with soft edge fades, while the
   logo above and the bell + profile below stay put. */
function RailScroll({ tab, children }) {
  const ref = useRef(null)
  const [edges, setEdges] = useState('')
  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const up = el.scrollTop > 2
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 2
    setEdges(`${up ? ' can-up' : ''}${down ? ' can-down' : ''}`)
  }, [])
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    return () => ro.disconnect()
  }, [measure])
  // bring the active item into view when the tab changes
  useEffect(() => {
    const on = ref.current?.querySelector('.ed-rail-item.on')
    on?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [tab])
  return (
    <div ref={ref} className={`hm-rail-scroll${edges}`} onScroll={measure}>
      {children}
    </div>
  )
}
const TAB_KEY = 'qalamai.tab'
const readRailOpen = () => {
  if (window.innerWidth <= 640) return false // on phones the open rail covers the page
  try {
    const saved = localStorage.getItem(RAIL_KEY)
    if (saved !== null) return saved === '1'
  } catch {
    /* storage unavailable */
  }
  return window.innerWidth > 640
}

const TOOLS = [
  { icon: TextAa, app: 'alifbo', color: 'teal' },
  { icon: FilePdf, app: 'pdf', color: 'red' },
  { icon: Translate, app: 'tarjima', color: 'green' },
  { icon: FileMagnifyingGlass, app: 'plagiat', color: 'amber' },
].map((x) => ({ ...x, get label() { return t(`hm.tools.${x.app}`) } }))

/** Soft tinted tile for utility tools (distinct from the gradient "create" tiles). */
function ToolTile({ icon: Icon, color, app }) {
  if (TOOL_ART[app]) return <CatTile img={TOOL_ART[app]} />
  const c = COLORS[color]
  return (
    <span className="hm-cat-tile soft" style={{ background: c.band, color: c.to }}>
      <Icon size={27} weight="duotone" />
    </span>
  )
}

/**
 * The row of type and tool tiles: scrolls sideways when it doesn't fit, with arrows and faded
 * edges; centred when it does. `after` stays outside the scroller, so its menu isn't clipped.
 */
function CatsCarousel({ children, after, title }) {
  const ref = useRef(null)
  const wrap = useRef(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      setEdge({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
      // phones: the little scroll indicator under the grid (thumb size and position)
      const max = el.scrollWidth - el.clientWidth
      const w = wrap.current?.style
      w?.setProperty('--cats-vis', String(Math.min(1, el.clientWidth / Math.max(1, el.scrollWidth))))
      w?.setProperty('--cats-p', String(max > 0 ? Math.abs(el.scrollLeft) / max : 0))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [])
  const go = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.75, behavior: 'smooth' })
  return (
    <div ref={wrap} className={`hm-cats-wrap ${edge.l ? 'can-l' : ''} ${edge.r ? 'can-r' : ''}`}>
      {title && <h2 className="hm-cats-title">{title}</h2>}
      <div className="hm-cats-view">
        <button type="button" className="hm-cats-arrow prev" onClick={() => go(-1)} aria-label={t('hm.scrollPrev')} tabIndex={edge.l ? 0 : -1}>
          <CaretLeft size={16} weight="bold" />
        </button>
        <div className="hm-cats" ref={ref}>
          {children}
        </div>
        <button type="button" className="hm-cats-arrow next" onClick={() => go(1)} aria-label={t('hm.scrollNext')} tabIndex={edge.r ? 0 : -1}>
          <CaretRight size={16} weight="bold" />
        </button>
      </div>
      {after && <div className="hm-cats-after">{after}</div>}
      <span className="hm-cats-track" aria-hidden="true">
        <i />
      </span>
    </div>
  )
}

function Section({ title, action, onAction, children }) {
  return (
    <section className="hm-section">
      <div className="hm-section-head">
        <h2>{title}</h2>
        {action && (
          <button className="hm-link" onClick={onAction}>
            {action}
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

export default function HomePage({
  designs, onCreate, onOpenDesign, onDuplicateDesign, onDeleteDesign, onRenameDesign, onOpenApp, onOpenPricing, onCreateKit, notify,
}) {
  // remember the section, so coming back from an editor lands where the user was
  const [tab, setTab] = useState(() => sessionStorage.getItem(TAB_KEY) || 'home')
  useEffect(() => {
    sessionStorage.setItem(TAB_KEY, tab)
    trackView(tab === 'home' ? '/app' : `/app/${tab}`)
  }, [tab])
  // a tapped phone notification (public/sw.js) opens the notices
  useEffect(() => {
    const open = () => setTab('notifications')
    window.addEventListener('qalam:open-notifications', open)
    return () => window.removeEventListener('qalam:open-notifications', open)
  }, [])
  const [railOpen, setRailOpen] = useState(readRailOpen)
  const railRef = useRef(null)
  // phones: the app looks like a mobile app — a bottom tab bar, and the rail becomes a drawer
  const isPhone = useIsPhone()
  useEffect(() => {
    if (isPhone) setRailOpen(false)
  }, [isPhone])
  // a section picked in the phone drawer closes it
  const viaRail = (fn) => () => {
    fn()
    if (isPhone) setRailOpen(false)
  }
  // other screens (a notice) can switch the tab
  useEffect(() => {
    const on = (e) => { setTab(e.detail); setQ('') }
    window.addEventListener('qalam:home-tab', on)
    return () => window.removeEventListener('qalam:home-tab', on)
  }, [])
  // Juma sovğasi: a dot on «Aksiyalar» while it waits, and a popup once per Friday
  const gift = useFridayGift()
  const [giftPop, setGiftPop] = useState(false)
  // New Year season: when a gift waits (Friday; New Year once the admin switches it on) Qorbobo
  // flies over the screen with music and drops it (src/santa/) instead of the plain Friday popup
  const santa = inSnowSeason()
  const { flies: santaFlies } = useSantaPrefs()
  const santaGifts = useMemo(
    () =>
      [
        gift?.newYear?.canClaim && { kind: 'ny', coins: gift.newYear.coins },
        gift?.canClaim && { kind: 'friday', coins: gift.coins },
      ].filter(Boolean),
    [gift?.newYear?.canClaim, gift?.newYear?.coins, gift?.canClaim, gift?.coins],
  )
  useEffect(() => {
    if (gift?.canClaim && !santa && tab !== 'promos' && !fridaySeen(gift.endsAt)) setGiftPop(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gift?.canClaim, gift?.endsAt])
  const [me, setMe] = useState(currentUser)
  useEffect(() => onUser(setMe), [])
  // a partner's link (?promo=CODE): once signed in, offer the code's reward (once per session)
  const myPromo = useMyPromo()
  const [promoPop, setPromoPop] = useState(false)
  useEffect(() => {
    if (myPromo === null && linkedPromo() && !giftPop && !sessionStorage.getItem('qalam.promoPop')) setPromoPop(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myPromo])
  // «Qöllab-quvvatlaş» as an ad: once per session, a signed-in user resting on the home tab sees the
  // donation dialog by itself (closes with ×); not over the Friday gift or a partner's promo popup.
  useEffect(() => {
    // not in a visit Qorbobo brings a gift in (it would cover his flight or the celebration)
    if (santa && santaGifts.length) {
      try {
        sessionStorage.setItem('qalam.donatePop', '1')
      } catch {
        /* storage unavailable */
      }
      return
    }
    if (tab !== 'home' || !me || me.isGuest || giftPop || promoPop || sessionStorage.getItem('qalam.donatePop')) return
    let live = true
    const timer = setTimeout(() => {
      getDonateInfo().then(
        (info) => {
          if (!live || !info?.enabled || sessionStorage.getItem('qalam.donatePop')) return
          sessionStorage.setItem('qalam.donatePop', '1')
          openDonate()
        },
        () => {},
      )
    }, santa && santaFlies ? 20000 : 3000) // after Qorbobo's entry flight (12 s song), not over it
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [tab, me, giftPop, promoPop, santa, santaGifts.length, santaFlies])
  const [unread, setUnread] = useState(0)
  useEffect(() => onUnread(setUnread), [])
  const meId = me?.id
  useEffect(() => (meId ? watchUnread() : undefined), [meId])
  const [profile, setProfile] = useState(loadProfile)
  const onProfile = useCallback((p) => setProfile(p), [])
  useEffect(() => onSynced((got) => got.profile && setProfile(loadProfile())), [])
  useEffect(() => {
    if (isPhone) return
    try {
      localStorage.setItem(RAIL_KEY, railOpen ? '1' : '0')
    } catch {
      /* storage unavailable */
    }
  }, [railOpen, isPhone])
  const [mode, setMode] = useState('ai')
  const [q, setQ] = useState('')
  const [heroType, setHeroType] = useState('Prezentatsiya')
  // The composer always needs a type, but the tile row lights up only once the user has chosen one.
  const [typeChosen, setTypeChosen] = useState(false)
  const chooseType = (label) => {
    setHeroType(label)
    setTypeChosen(true)
  }
  const [filesTab, setFilesTab] = useState('tools')
  // a topic handed over to the AI taqdimot page (from the "+ Yaratiş" sheet)
  const [deckTopic, setDeckTopic] = useState(() => {
    const v = sessionStorage.getItem('qalamai.deckTopic') ?? ''
    sessionStorage.removeItem('qalamai.deckTopic')
    return v
  })
  // the Prezentatsiya app (App.jsx) sends its topic here: the AI taqdimot page writes the deck
  useEffect(() => {
    const go = (e) => {
      sessionStorage.removeItem('qalamai.deckTopic')
      setDeckTopic(e.detail?.topic ?? '')
      setTab('aideck')
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('qalam:ai-deck', go)
    return () => window.removeEventListener('qalam:ai-deck', go)
  }, [])
  // the Referat / Kurs işi apps (App.jsx): the composer with that type and topic
  useEffect(() => {
    const go = ({ type, topic, pages }) => {
      sessionStorage.removeItem('qalamai.aiType')
      setTab('home')
      pickType(type)
      setQ(topic ?? '')
      // pages chosen in the Telegram bot: the composer opens with them (Hero reads this)
      if (pages) {
        const preset = { type, opts: { count: Number(pages) } }
        sessionStorage.setItem('qalamai.aiOpts', JSON.stringify(preset))
        window.dispatchEvent(new CustomEvent('qalam:ai-opts', { detail: preset }))
      }
      window.scrollTo({ top: 0 })
    }
    const saved = sessionStorage.getItem('qalamai.aiType')
    if (saved) {
      try {
        go(JSON.parse(saved))
      } catch {
        sessionStorage.removeItem('qalamai.aiType')
      }
    }
    const on = (e) => go(e.detail ?? {})
    window.addEventListener('qalam:ai-type', on)
    return () => window.removeEventListener('qalam:ai-type', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [creating, setCreating] = useState(false)
  const openCreate = useCallback(() => setCreating(true), [])
  // Ctrl/⌘+K opens the "+ Yaratiş" sheet from anywhere on the home screens
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCreating((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Category tiles pick the type in the composer, then the cursor waits for a topic.
  const pickType = (label) => {
    chooseType(label)
    setMode('ai')
    // on phones the composer sits below the app header, so bring it into view instead of the page top
    if (isPhone) input.current?.closest('.hx')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else window.scrollTo({ top: 0, behavior: 'smooth' })
    setTimeout(() => input.current?.focus({ preventScroll: true }), 380)
  }

  // Document types (referat, kurs ishi…) open as an A4 file in the file editor.
  const createDoc = ({ name, html, kind, type, ai = false }) => {
    if (!saveDocs([blankDoc(name, html, type), ...loadDocs()])) {
      notify(t('hm.saveFailed'))
      return
    }
    setQ('')
    setFilesTab('docs')
    setTab('files')
    window.scrollTo({ top: 0 })
    notify(t(ai ? 'hm.docAiReady' : 'hm.docReady', { kind }))
  }
  // a type's template picked on the Templates page: remembered for that type, and the composer opens
  // on it so the next document (or report / portfolio) is built in that design
  const useTypeTemplate = (type, id, { silent = false } = {}) => {
    setTypeTemplate(type, id)
    if (silent) return
    setTab('home')
    pickType(type)
    notify(t('ds.picked', { name: isDocType(type) ? docStyleOf(id).label : getTemplate(id).name }))
  }
  // "+ Yangi" menus send every type here: the A4 ones open in the file editor, not as slides
  const createAny = (o) => {
    if (o?.type && isDocType(o.type)) createDoc({ name: kindLabel(o.type), kind: kindLabel(o.type), type: o.type })
    else onCreate(o)
  }
  const input = useRef(null)

  const query = mode === 'search' ? q.trim().toLowerCase() : ''
  const foundDesigns = query ? designs.filter((d) => `${d.name} ${d.kind} ${kindLabel(d.kind)}`.toLowerCase().includes(query)) : []
  const foundTemplates = query
    ? TEMPLATES.filter((tpl) => `${tpl.name} ${tpl.sample.title} ${tpl.sample.subtitle}`.toLowerCase().includes(query))
    : []

  const designGrid = (list) => (
    <div className="dz-grid">
      {list.map((d) => (
        <DesignCard key={d.id} d={d} onOpen={onOpenDesign} onDuplicate={onDuplicateDesign} onDelete={onDeleteDesign} onRename={onRenameDesign} />
      ))}
    </div>
  )

  const templateGrid = (list) => (
    <div className="hm-tpl-grid">
      {list.map((tpl) => (
        <figure key={tpl.id} className="hm-tpl">
          <TemplateCard tpl={tpl} onClick={() => onCreate({ templateId: tpl.id })} />
          <figcaption>
            {tpl.name}
            {tpl.pro && <ProBadge size="xs" />}
          </figcaption>
        </figure>
      ))}
    </div>
  )

  // Alifbo and PDF tools have their own pages; other apps still open as a modal.
  const openApp = (id) => {
    // Plagiat and Qayta yoziş open the Originality suite on that tool
    if (id === 'plagiat' || id === 'qaytayozish') {
      const tool = id === 'plagiat' ? 'plagiarism' : 'humanize'
      sessionStorage.setItem('qalamai.or.tab', tool)
      window.dispatchEvent(new CustomEvent('qalam:or-tab', { detail: tool }))
      setTab('originality')
      setQ('')
      window.scrollTo({ top: 0 })
      return
    }
    if (id === 'alifbo' || id === 'pdf') {
      setTab(id === 'pdf' ? 'files' : 'alifbo')
      setFilesTab('tools')
      setQ('')
      window.scrollTo({ top: 0 })
    } else onOpenApp(id)
  }

  const RAIL = [
    { id: 'home', label: t('hm.rail.home'), icon: HouseSimple, onClick: () => { setTab('home'); setQ('') } },
    { id: 'aideck', label: t('ad.rail'), icon: MagicWand, onClick: () => { setDeckTopic(''); setTab('aideck'); setQ('') } },
    { id: 'originality', label: t('or.rail'), icon: ShieldCheck, onClick: () => { setTab('originality'); setQ('') } },
    { id: 'projects', label: t('hm.rail.projects'), icon: FolderSimple, onClick: () => { setTab('projects'); setQ('') } },
    { id: 'templates', label: t('hm.rail.templates'), icon: Layout, onClick: () => { setTab('templates'); setQ('') } },
    { id: 'media', label: t('hm.rail.media'), icon: Images, onClick: () => { setTab('media'); setQ('') } },
    { id: 'files', label: t('hm.rail.files'), icon: FileText, onClick: () => { setTab('files'); setQ('') } },
    { id: 'alifbo', label: t('hm.rail.alifbo'), icon: TextAa, onClick: () => { setTab('alifbo'); setQ('') } },
    { id: 'promos', label: t('ak.rail'), icon: Gift, dot: gift?.canClaim, onClick: () => { setTab('promos'); setQ('') } },
    { id: 'leaders', label: t('lb.rail'), icon: Trophy, onClick: () => { setTab('leaders'); setQ('') } },
  ]

  return (
    <div className={`hm ${railOpen ? 'rail-open' : ''}`}>
      {/* ───── Rail ───── */}
      <div className="hm-side">
      <nav className="hm-rail" ref={railRef}>
        <RailSnow rail={railRef} />
        <div className="hm-brand">
          {railOpen ? (
            <>
              <button className="hm-brand-logo" onClick={viaRail(() => { setTab('home'); setQ('') })} aria-label={t('hm.rail.home')}>
                <Wordmark size={22} />
              </button>
              {isPhone && <LangSwitch className="hm-rail-lang" />}
            </>
          ) : (
            <button className="hm-brand-logo" onClick={() => setRailOpen(true)} aria-label={t('hm.openPanel')} title={t('hm.openPanel')}>
              <QalamNib height={34} />
            </button>
          )}
        </div>

        <RailScroll tab={tab}>
        <button className={`hm-new ${creating ? 'on' : ''}`} onClick={viaRail(() => setCreating(true))} title={railOpen ? undefined : `${t('cs.new')} · ${IS_MAC ? '⌘K' : 'Ctrl+K'}`}>
          <span className="hm-new-icon">
            <Plus size={22} weight="bold" />
          </span>
          <span className="hm-new-label">{t('cs.new')}</span>
          <kbd className="hm-new-kbd">{IS_MAC ? '⌘K' : 'Ctrl K'}</kbd>
        </button>

        {RAIL.map(({ id, label, icon: Icon, pro, dot, onClick }) => {
          const active = id === tab || (id === 'home' && tab === 'home')
          return (
            <button key={id} className={`ed-rail-item ${active ? 'on' : ''}`} onClick={viaRail(onClick)} title={railOpen ? undefined : label}>
              <span className="ed-rail-icon">
                <Icon size={22} weight={active ? 'duotone' : 'regular'} />
                {pro && (
                  <ProBadge size="xs" label={false} className="ed-rail-pro" />
                )}
                {dot && <span className="hm-rail-dot" aria-hidden="true" />}
              </span>
              <span className="ed-rail-label">{label}</span>
            </button>
          )
        })}
        </RailScroll>

        <div className="hm-rail-bottom">
          <button
            className={`ed-ibtn hm-bell ${tab === 'notifications' ? 'on' : ''}`}
            onClick={viaRail(() => { setTab('notifications'); setQ('') })}
            aria-label={unread ? `${t('hm.notifs')} (${unread})` : t('hm.notifs')}
            title={t('hm.notifs')}
          >
            <Bell size={20} weight={tab === 'notifications' ? 'duotone' : 'regular'} />
            {unread > 0 && <span className="hm-bell-dot">{unread > 9 ? '9+' : unread}</span>}
            <span className="hm-bell-label">{t('hm.notifs')}</span>
          </button>
          <div className="hm-me-row">
          <button className={`hm-me ${tab === 'profile' ? 'on' : ''}`} onClick={viaRail(() => { setTab('profile'); setQ('') })} aria-label={t('hm.profile')} title={railOpen ? undefined : t('hm.profile')}>
            <span className="hm-avatar">
              {me?.avatarUrl ? <img src={apiUrl(me.avatarUrl)} alt="" /> : initials(profile.fullName) || 'Q'}
            </span>
            <span className="hm-me-text">
              <b>{profile.fullName.trim().split(/\s+/).slice(0, 2).join(' ') || t('hm.fillProfile')}</b>
              <small>{me?.isGuest ? t('hm.guest') : me?.tier ? t('hm.tier', { tier: me.tier }) : t('hm.freePlan')}</small>
            </span>
          </button>
          {me?.isGuest && (
            <a className="hm-login" href="#/auth/login" title={t('hm.signIn')}>
              <SignIn size={16} weight="bold" /> <span>{t('hm.signIn')}</span>
            </a>
          )}
          {me && !me.isGuest && (
            <button className="ed-ibtn hm-signout" onClick={signOut} aria-label={t('hm.signOut')} title={t('hm.signOut')}>
              <SignOut size={18} />
            </button>
          )}
          </div>
        </div>
      </nav>
        <button
          className="hm-rail-toggle"
          onClick={() => setRailOpen((v) => !v)}
          aria-label={railOpen ? t('hm.closePanel') : t('hm.openPanel')}
          title={railOpen ? t('hm.closePanel') : t('hm.openPanel')}
        >
          {railOpen ? <CaretLeft size={13} weight="bold" /> : <CaretRight size={13} weight="bold" />}
        </button>
      </div>

      {isPhone && railOpen && <button type="button" className="mx-backdrop" onClick={() => setRailOpen(false)} aria-label={t('hm.closePanel')} />}

      {giftPop && (
        <Suspense fallback={null}>
          <FridayGift gift={gift} notify={notify} onClose={() => setGiftPop(false)} onOpen={() => { setTab('promos'); setQ('') }} />
        </Suspense>
      )}

      {santa && me && !me.isGuest && !creating && (
        <Suspense fallback={null}>
          <SantaSky gifts={santaGifts} phone={isPhone} ambient={santaFlies} onClaimed={() => setTimeout(promosChanged, 50)} />
        </Suspense>
      )}

      {promoPop && !giftPop && (
        <Suspense fallback={null}>
          <PromoLinkPop onClose={() => setPromoPop(false)} />
        </Suspense>
      )}

      {creating && (
        <Suspense fallback={null}>
          <CreateSheet
            onClose={() => setCreating(false)}
            onAi={(id, topic) => {
              if (id === 'Prezentatsiya') {
                setDeckTopic(topic ?? '')
                setTab('aideck')
                window.scrollTo({ top: 0 })
                return
              }
              setTab('home')
              pickType(id)
              setQ(topic)
            }}
            onBlank={(c) => {
              if (blueprintOf(c.id).format === 'doc') createDoc({ name: c.label, kind: c.label, type: c.id })
              else onCreate({ templateId: c.templateId, kind: c.kind, blank: true })
            }}
            onKit={(type) => onCreateKit(type)}
            onTool={openApp}
          />
        </Suspense>
      )}

      {/* ───── Main ───── */}
      <main className="hm-main">
        <header className={`hm-top ${tab === 'home' ? 'is-home' : ''}`}>
          <button className="hm-top-logo" onClick={() => { setTab('home'); setQ('') }} aria-label={t('hm.rail.home')}>
            <Wordmark size={19} />
          </button>
          {/* phones: the app bar names the screen */}
          {isPhone && tab !== 'home' && <h1 className="hm-top-title">{RAIL.find((r) => r.id === tab)?.label ?? (tab === 'notifications' ? t('hm.notifs') : tab === 'profile' ? t('hm.profile') : '')}</h1>}
          <div className="hm-top-right">
            {me && <SyncBadge />}
            {!isPhone && <SnowToggle />}
            <ThemeToggle />
            <LangSwitch />
            <CoinChip onClick={onOpenPricing} />
            {isPhone && <DonateButton compact />}
          </div>
          {!isPhone && <DonateButton className="hm-top-donate" />}
        </header>

        {tab === 'aideck' ? (
          <Suspense fallback={<TabLoading />}>
          <AiDeckView key={deckTopic} initialTopic={deckTopic} onCreate={onCreate} notify={notify} />
          </Suspense>
        ) : tab === 'originality' ? (
          <Suspense fallback={<TabLoading />}>
          <OriginalityView notify={notify} />
          </Suspense>
        ) : tab === 'projects' ? (
          <Suspense fallback={<TabLoading />}>
          <ProjectsView
            designs={designs}
            onTab={(next) => { setTab(next); setQ('') }}
            onCreate={createAny}
            onOpen={onOpenDesign}
            onDuplicate={onDuplicateDesign}
            onDelete={onDeleteDesign}
            onRename={onRenameDesign}
          />
          </Suspense>
        ) : tab === 'alifbo' ? (
          <Suspense fallback={<TabLoading />}>
          <AlifboView onTab={(next) => { setTab(next); setQ('') }} onOpenPricing={onOpenPricing} />
          </Suspense>
        ) : tab === 'templates' ? (
          <Suspense fallback={<TabLoading />}>
          <TemplatesView onTab={(next) => { setTab(next); setQ('') }} onCreate={onCreate} onCreateKit={onCreateKit} onUseTypeTemplate={useTypeTemplate} />
          </Suspense>
        ) : tab === 'files' ? (
          <Suspense fallback={<TabLoading />}>
          <FilesStudio key={filesTab} initialTab={filesTab} notify={notify} onOpenPricing={onOpenPricing} />
          </Suspense>
        ) : tab === 'media' ? (
          <Suspense fallback={<TabLoading />}>
          <MediaView notify={notify} />
          </Suspense>
        ) : tab === 'notifications' ? (
          <Suspense fallback={<TabLoading />}>
          <NotificationsView onCreate={openCreate} onOpenPricing={onOpenPricing} />
          </Suspense>
        ) : tab === 'promos' ? (
          <Suspense fallback={<TabLoading />}>
          <PromosView notify={notify} />
          </Suspense>
        ) : tab === 'leaders' ? (
          <Suspense fallback={<TabLoading />}>
          <LeadersView onCreate={openCreate} onTab={(next) => { setTab(next); setQ(''); window.scrollTo({ top: 0 }) }} />
          </Suspense>
        ) : tab === 'profile' ? (
          <Suspense fallback={<TabLoading />}>
          <ProfileView profile={profile} onProfile={onProfile} notify={notify} />
          </Suspense>
        ) : (
          <>
          {isPhone && tab === 'home' && (
            <MobileHome
              me={me}
              profile={profile}
              designs={designs}
              gift={gift}
              unread={unread}
              search={mode === 'search' ? q : ''}
              onSearch={(v) => {
                setMode(v ? 'search' : 'ai')
                setQ(v)
              }}
              onTab={(next) => { setTab(next); setQ(''); window.scrollTo({ top: 0 }) }}
              onCreate={openCreate}
              onCoins={onOpenPricing}
              onProfile={() => { setTab('profile'); setQ(''); window.scrollTo({ top: 0 }) }}
            />
          )}
          {!(isPhone && query) && (
          <Hero
            mode={mode}
            onMode={setMode}
            q={q}
            onQ={setQ}
            inputRef={input}
            typeLabel={heroType}
            onType={chooseType}
            onCreate={onCreate}
            onCreateDoc={createDoc}
            notify={notify}
            onTab={(next) => { setTab(next); setQ(''); window.scrollTo({ top: 0 }) }}
          />
          )}

          {/* ───── Search results ───── */}
          {query ? (
            <>
              <Section title={t('hm.foundDesigns', { n: foundDesigns.length })}>
                {foundDesigns.length ? designGrid(foundDesigns) : <p className="hm-empty">{t('hm.noDesignMatch')}</p>}
              </Section>
              <Section title={t('hm.foundTemplates', { n: foundTemplates.length })}>
                {foundTemplates.length ? templateGrid(foundTemplates) : <p className="hm-empty">{t('hm.noTemplateMatch')}</p>}
              </Section>
            </>
          ) : tab === 'home' ? (
            <>
              <CatsCarousel
                title={t('hx.whatCreate')}
                after={
                  <Dropdown
                    align="right"
                    button={({ toggle }) => (
                      <button className="hm-cat tool" onClick={toggle}>
                        <CatTile img={ART.koproq} />
                        <span>{t('hm.more')}</span>
                      </button>
                    )}
                  >
                    {(close) => (
                      <>
                        <div className="pop-label">{t('hm.allApps')}</div>
                        {APPS.filter((a) => a.id !== 'muharrir').map((a) => (
                          <button key={a.id} className="menu-item" onClick={() => { close(); openApp(a.id) }}>
                            {a.name}
                            <span className="menu-hint">{a.soon ? t('ui.soon') : ''}</span>
                          </button>
                        ))}
                      </>
                    )}
                  </Dropdown>
                }
              >
                {CREATE.map((c) => (
                  <button key={c.id} className={`hm-cat ${typeChosen && heroType === c.id ? 'on' : ''}`} onClick={() => pickType(c.id)}>
                    <CatTile icon={c.icon} color={c.color} img={c.img} />
                    <span>{c.label}</span>
                  </button>
                ))}
                <span className="hm-cats-div" />
                {TOOLS.map((tool) => (
                  <button key={tool.app} className="hm-cat tool" onClick={() => openApp(tool.app)}>
                    <ToolTile icon={tool.icon} color={tool.color} app={tool.app} />
                    <span>{tool.label}</span>
                  </button>
                ))}
              </CatsCarousel>

              <Section title={t('hm.recent')} action={t('hm.all')} onAction={() => setTab('projects')}>
                {designs.length ? designGrid(designs.slice(0, 8)) : <p className="hm-empty">{t('hm.noDesigns')}</p>}
              </Section>

              <Section title={t('hm.forYou')} action={t('hm.all')} onAction={() => setTab('templates')}>
                {templateGrid(TEMPLATES.slice(0, 6))}
              </Section>
            </>
          ) : null}
          </>
        )}
      </main>

      {isPhone && tab === 'home' && !creating && <PhoneSnow />}
      {/* a full-screen sheet (Yaratiş) covers the tab bar */}
      {isPhone && !creating && (
        <TabBar
          tab={tab}
          menuOpen={railOpen}
          creating={creating}
          onTab={(next) => {
            setRailOpen(false)
            setTab(next)
            setQ('')
            setMode('ai')
            window.scrollTo({ top: 0 })
          }}
          onCreate={() => { setRailOpen(false); setCreating(true) }}
          onMenu={() => setRailOpen((v) => !v)}
        />
      )}
    </div>
  )
}
