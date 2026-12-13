// QalamAI admin panel — /admin. Its own small app: a password gate, then Statistika,
// Foydalanuvçilar and Sozlamalar. Pages are picked by the hash (#users, #settings).
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { lazy } from '../lib/lazy.js'
import { ArrowUpRight, BarChart3, Wallet, Bell, CreditCard, Gift, Heart, Instagram, Layers, LogOut, Menu, MessageSquare, Moon, Newspaper, PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck, Sun, TicketPercent, Users, Volume2, VolumeX, X } from 'lucide-react'
import { Wordmark } from '../components/ui.jsx'
import { admin, onSignedOut } from './api.js'
import Login from './Login.jsx'
import { AlertCards, NEW_PAYMENT, useAdminAlerts, useNewVersion, useSoundSetting } from './alerts.jsx'
import './admin.css'

const Dashboard = lazy(() => import('./Dashboard.jsx'))
const UsersPage = lazy(() => import('./Users.jsx'))
const ContentPage = lazy(() => import('./Content.jsx'))
const SettingsPage = lazy(() => import('./Settings.jsx'))
const ChatPage = lazy(() => import('./Chat.jsx'))
const NotificationsPage = lazy(() => import('./Notifications.jsx'))
const PaymentsPage = lazy(() => import('./Payments.jsx'))
const DonationsPage = lazy(() => import('./Donations.jsx'))
const SitePage = lazy(() => import('./Site.jsx'))
const PromosPage = lazy(() => import('./Promos.jsx'))
const PromoCodesPage = lazy(() => import('./PromoCodes.jsx'))
const OriginalityPage = lazy(() => import('./Originality.jsx'))
const AiBalancePage = lazy(() => import('./AiBalance.jsx'))
const IntegrationsPage = lazy(() => import('./Integrations.jsx'))
// same event name as Chat.jsx (kept here so the sidebar does not load that chunk)
const CHAT_CHANGED = 'qalam-admin-chat'
const PAYMENTS_CHANGED = 'qalam-admin-payments' // same as Payments.jsx

const NAV = [
  { id: 'stats', label: 'Statistika', icon: BarChart3 },
  { id: 'content', label: 'Yaratilganlar', icon: Layers },
  { id: 'users', label: 'Foydalanuvçilar', icon: Users },
  { id: 'payments', label: 'Tölovlar', icon: CreditCard },
  { id: 'donations', label: 'Donatlar', icon: Heart },
  { id: 'promos', label: 'Aksiyalar', icon: Gift },
  { id: 'promocodes', label: 'Promokodlar', icon: TicketPercent },
  { id: 'originality', label: 'Originallik', icon: ShieldCheck },
  { id: 'aibalance', label: 'AI balans', icon: Wallet },
  { id: 'integrations', label: 'Integratsiya', icon: Instagram },
  { id: 'chat', label: 'ChatBot', icon: MessageSquare },
  { id: 'notifications', label: 'Bildirişnomalar', icon: Bell },
  { id: 'site', label: 'Sayt', icon: Newspaper },
  { id: 'settings', label: 'Sozlamalar', icon: Settings },
]
const pageFromHash = () => {
  const h = window.location.hash.slice(1).split('/')[0] // #users/<id> is still the users page
  return NAV.some((n) => n.id === h) ? h : 'stats'
}

const THEME_KEY = 'qalam.admin.theme'
const FOLD_KEY = 'qalam.admin.sidebarFolded'
function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme)
    document.documentElement.dataset.adTheme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0c0e12' : '#f5f6f8')
  }, [theme])
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))]
}

export default function AdminApp() {
  const [state, setState] = useState('checking') // checking | out | in
  const [theme, toggleTheme] = useTheme()

  useEffect(() => {
    document.title = 'Admin — QalamAI'
    let robots = document.querySelector('meta[name=robots]')
    robots?.setAttribute('content', 'noindex, nofollow')
    document.querySelectorAll('link[rel=canonical], link[hreflang]').forEach((el) => el.remove()) // not a public page
    admin.me().then(
      () => setState('in'),
      () => setState('out'),
    )
    return onSignedOut(() => setState('out'))
  }, [])

  if (state === 'checking') return <div className="ad-root ad-boot" />
  if (state === 'out') return <Login onIn={() => setState('in')} theme={theme} toggleTheme={toggleTheme} />
  return <Shell theme={theme} toggleTheme={toggleTheme} onOut={() => setState('out')} />
}

function Shell({ theme, toggleTheme, onOut }) {
  const [page, setPage] = useState(pageFromHash)
  const [menu, setMenu] = useState(false)
  // desktop: the sidebar folds to icons only (remembered on this browser)
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === '1')
  const toggleFold = () =>
    setFolded((f) => {
      localStorage.setItem(FOLD_KEY, f ? '0' : '1')
      return !f
    })
  const unread = useUnreadChat()
  const waiting = useWaitingPayments()
  const [soundOn, toggleSound, soundTest] = useSoundSetting()
  const stale = useNewVersion()
  const alerts = useAdminAlerts(soundOn)

  useEffect(() => {
    const on = () => setPage(pageFromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  // the menu scrolls on short screens; brand above and the foot below stay put
  const navRef = useRef(null)
  const [navEdges, setNavEdges] = useState('')
  const measureNav = useCallback(() => {
    const el = navRef.current
    if (!el) return
    const up = el.scrollTop > 2
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 2
    setNavEdges(`${up ? ' can-up' : ''}${down ? ' can-down' : ''}`)
  }, [])
  useEffect(() => {
    const el = navRef.current
    if (!el) return undefined
    measureNav()
    const ro = new ResizeObserver(measureNav)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measureNav, folded])
  useEffect(() => {
    navRef.current?.querySelector('.ad-nav-item.on')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [page])

  const go = (id) => {
    window.location.hash = id === 'stats' ? '' : id
    setPage(id)
    setMenu(false)
    window.scrollTo({ top: 0 })
  }
  const logout = useCallback(async () => {
    await admin.logout().catch(() => {})
    onOut()
  }, [onOut])

  return (
    <div className={`ad-root ad-shell ${menu ? 'menu-open' : ''} ${folded ? 'side-folded' : ''}`}>
      <aside className="ad-side">
        <div className="ad-brand">
          <Wordmark size={21} />
          <span className="ad-brand-tag">Admin</span>
          <button className="ad-icon ad-side-fold" onClick={toggleFold} aria-label={folded ? 'Menyuni oçiş' : 'Menyuni yopiş'} title={folded ? 'Menyuni oçiş' : 'Menyuni yopiş'}>
            {folded ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button className="ad-icon ad-side-close" onClick={() => setMenu(false)} aria-label="Yopiş">
            <X size={18} />
          </button>
        </div>
        <nav className={`ad-nav${navEdges}`} ref={navRef} onScroll={measureNav}>
          {NAV.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`ad-nav-item ${page === id ? 'on' : ''}`} onClick={() => go(id)} title={folded ? label : undefined}>
              <Icon size={18} strokeWidth={1.9} />
              <span className="ad-nav-label">{label}</span>
              {id === 'chat' && unread > 0 && <span className="ad-nav-count">{unread > 99 ? '99+' : unread}</span>}
              {id === 'payments' && waiting > 0 && <span className="ad-nav-count">{waiting > 99 ? '99+' : waiting}</span>}
              {id === 'donations' && alerts.donationsWaiting > 0 && <span className="ad-nav-count">{alerts.donationsWaiting > 99 ? '99+' : alerts.donationsWaiting}</span>}
            </button>
          ))}
        </nav>
        <div className="ad-side-foot">
          <button className={`ad-nav-item ad-sound ${soundOn ? 'on' : ''}`} onClick={toggleSound} title={soundOn ? 'Ovozli ogohlantiriş yoqiq — öçiriş' : 'Ovozli ogohlantiriş öçiq — yoqiş'} role="switch" aria-checked={soundOn}>
            {soundOn ? <Volume2 size={18} strokeWidth={1.9} /> : <VolumeX size={18} strokeWidth={1.9} />}
            <span className="ad-nav-label">Ovozli ogohlantiriş</span>
            <span className={`ad-switch ${soundOn ? 'on' : ''}`} aria-hidden="true" />
          </button>
          <button className="ad-nav-item" onClick={toggleTheme} title={folded ? (theme === 'dark' ? 'Yoruğ rejim' : 'Qoronği rejim') : undefined}>
            {theme === 'dark' ? <Sun size={18} strokeWidth={1.9} /> : <Moon size={18} strokeWidth={1.9} />}
            <span className="ad-nav-label">{theme === 'dark' ? 'Yoruğ rejim' : 'Qoronği rejim'}</span>
          </button>
          <a className="ad-nav-item" href="/" target="_blank" rel="noreferrer" title={folded ? 'Saytni oçiş' : undefined}>
            <ArrowUpRight size={18} strokeWidth={1.9} />
            <span className="ad-nav-label">Saytni oçiş</span>
          </a>
          <button className="ad-nav-item" onClick={logout} title={folded ? 'Çiqiş' : undefined}>
            <LogOut size={18} strokeWidth={1.9} />
            <span className="ad-nav-label">Çiqiş</span>
          </button>
        </div>
      </aside>
      <div className="ad-scrim" onClick={() => setMenu(false)} />
      <AlertCards cards={alerts.cards} dismiss={alerts.dismiss} go={go} needTap={alerts.needTap} soundOn={soundOn} test={soundTest} stale={stale} />
      <main className="ad-main">
        <div className="ad-topbar">
          <button className="ad-icon" onClick={() => setMenu(true)} aria-label="Menyu">
            <Menu size={20} />
          </button>
          <Wordmark size={18} />
          <span className="ad-brand-tag">Admin</span>
        </div>
        <Suspense fallback={<PageSkeleton />}>
          {page === 'stats' && <Dashboard />}
          {page === 'content' && <ContentPage />}
          {page === 'users' && <UsersPage />}
          {page === 'chat' && <ChatPage />}
          {page === 'notifications' && <NotificationsPage />}
          {page === 'payments' && <PaymentsPage />}
          {page === 'donations' && <DonationsPage />}
          {page === 'promos' && <PromosPage />}
          {page === 'promocodes' && <PromoCodesPage />}
          {page === 'originality' && <OriginalityPage />}
          {page === 'aibalance' && <AiBalancePage />}
          {page === 'integrations' && <IntegrationsPage />}
          {page === 'site' && <SitePage />}
          {page === 'settings' && <SettingsPage onOut={onOut} />}
        </Suspense>
      </main>
    </div>
  )
}

/** New QalamChat messages for the sidebar badge: on load, every minute, and after a status change. */
function useUnreadChat() {
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    const load = () => admin.chat({ status: 'new', limit: 1 }).then((r) => live && setN(r.counts.new), () => {})
    load()
    const id = setInterval(load, 60_000)
    window.addEventListener(CHAT_CHANGED, load)
    return () => {
      live = false
      clearInterval(id)
      window.removeEventListener(CHAT_CHANGED, load)
    }
  }, [])
  return n
}

/** Payments waiting for a check, for the sidebar badge: on load, every 30 s, and after a decision. */
function useWaitingPayments() {
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    const load = () => admin.payments({ status: 'pending', limit: 1 }).then((r) => live && setN(r.counts.pending), () => {})
    load()
    const id = setInterval(load, 30_000)
    window.addEventListener(PAYMENTS_CHANGED, load)
    window.addEventListener(NEW_PAYMENT, load)
    return () => {
      live = false
      clearInterval(id)
      window.removeEventListener(PAYMENTS_CHANGED, load)
      window.removeEventListener(NEW_PAYMENT, load)
    }
  }, [])
  return n
}

export function PageSkeleton() {
  return (
    <div className="ad-page">
      <div className="ad-sk ad-sk-title" />
      <div className="ad-kpis">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="ad-card ad-sk ad-sk-kpi" />
        ))}
      </div>
      <div className="ad-card ad-sk ad-sk-chart" />
    </div>
  )
}
