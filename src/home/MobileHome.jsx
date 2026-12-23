// Phones: the home tab as a mobile app screen — profile header, search, story tiles,
// summary cards — plus the bottom tab bar used on every tab.
import { ThemeToggle } from '../components/ThemeToggle.jsx'
import { useEffect, useMemo, useState } from 'react'
import {
  MagnifyingGlass, Gift, Bell, CaretRight, Layout,
  Plus, HouseSimple, FolderSimple, List, X, ArrowUpRight, UserPlus,
} from '@phosphor-icons/react'
import { CoinIcon } from '../components/Coins.jsx'
import { DonateHeart } from '../components/Donate.jsx'
import { openDonate } from '../donate.js'
import { COIN_COSTS, som, useWallet } from '../coins.js'
import { apiUrl } from '../api.js'
import { initials } from '../profile.js'
import { loadDocs } from '../docs.js'
import { t } from '../i18n/index.js'
import './mobile-app.css'

const PHONE = '(max-width: 640px)'

/** true while the screen is phone-sized. */
export function useIsPhone() {
  const [on, setOn] = useState(() => window.matchMedia(PHONE).matches)
  useEffect(() => {
    const mq = window.matchMedia(PHONE)
    const on = () => setOn(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return on
}

// Story tiles: designed square covers (public/stories/<id>.webp, 288 px). The colour is
// shown while the picture loads.
const STORIES = [
  { id: 'aideck', tab: 'aideck', bg: '#c9f25a' },
  { id: 'friday', tab: 'promos', bg: '#6f5cf2' },
  { id: 'alifbo', tab: 'alifbo', bg: '#3fa596' },
  { id: 'templates', tab: 'templates', bg: '#4a8fe6' },
  { id: 'pdf', tab: 'files', bg: '#e2665f' },
  { id: 'media', tab: 'media', bg: '#2a2b30' },
]
const SEEN_KEY = 'qalamai.stories.seen'
const readSeen = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'))
  } catch {
    return new Set()
  }
}

// how many months the little activity chart on the projects card shows
const MONTHS = 6

export default function MobileHome({ me, profile, designs, gift, unread, search, onSearch, onTab, onCreate, onProfile, onCoins }) {
  const wallet = useWallet()
  const [seen, setSeen] = useState(readSeen)
  const openStory = (s) => {
    const next = new Set(seen).add(s.id)
    setSeen(next)
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...next]))
    } catch {
      /* storage unavailable */
    }
    onTab(s.tab)
  }

  const name = profile.fullName.trim().split(/\s+/)[0] || t('hm.fillProfile')

  // all the user's work (designs + documents): the total, this month, and per month for the chart
  const { total, month, bars } = useMemo(() => {
    const docs = loadDocs()
    const now = new Date()
    const starts = Array.from({ length: MONTHS }, (_, i) => new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1 - i), 1).getTime())
    const counts = Array(MONTHS).fill(0)
    for (const at of [...designs.map((d) => d.updatedAt ?? 0), ...docs.map((d) => d.updatedAt ?? 0)]) {
      for (let i = MONTHS - 1; i >= 0; i--) {
        if (at >= starts[i]) {
          counts[i]++
          break
        }
      }
    }
    const top = Math.max(1, ...counts)
    return {
      total: designs.length + docs.length,
      month: counts[MONTHS - 1],
      bars: counts.map((n) => 0.22 + 0.78 * (n / top)),
    }
  }, [designs])

  // «19 ta loyiha» → big «19» + small «ta loyiha», whatever the language puts around the number
  const countText = t('mx.count', { n: total })
  const at = countText.indexOf(String(total))
  const [before, after] = at < 0 ? ['', countText] : [countText.slice(0, at), countText.slice(at + String(total).length)]
  const coins = wallet.ready ? wallet.coins : null
  const deckCost = COIN_COSTS.prezentatsiya.cost


  return (
    <div className="mx">
      <section className="mx-sheet">
        <header className="mx-head">
          <div className="mx-me">
            <button type="button" className="mx-ava" onClick={onProfile} aria-label={t('hm.profile')}>
              {me?.avatarUrl ? <img src={apiUrl(me.avatarUrl)} alt="" /> : initials(profile.fullName) || 'Q'}
            </button>
            <div className="mx-me-text">
              <button type="button" className="mx-name-btn" onClick={onProfile}>
                <span className="mx-name">{name}</span>
                <CaretRight size={16} weight="bold" />
              </button>
              {/* QalamCoin balance — opens the coin shop */}
              <button type="button" className="mx-coin" onClick={onCoins} title={t('coin.chipTitle')}>
                <CoinIcon size={14} />
                <b>{wallet.ready ? som(wallet.coins) : '—'}</b>
                <Plus size={10} weight="bold" />
              </button>
            </div>
          </div>
          <div className="mx-head-acts">
            <ThemeToggle size={19} />
            <button type="button" className="mx-round soft" onClick={() => onTab('notifications')} aria-label={t('hm.notifs')}>
              <Bell size={21} weight="fill" />
              {unread > 0 && <span className="mx-count">{unread > 9 ? '9+' : unread}</span>}
            </button>
            <button type="button" className="mx-round donate" onClick={openDonate} aria-label={t('don.btnTitle')}>
              <DonateHeart size={21} />
            </button>
            <button type="button" className="mx-round gift" onClick={() => onTab('promos')} aria-label={t('ak.rail')}>
              <Gift size={21} weight="fill" />
              {gift?.canClaim && <span className="mx-dot" aria-hidden="true" />}
            </button>
          </div>
        </header>

        <label className="mx-search">
          <MagnifyingGlass size={19} weight="bold" />
          <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder={t('mx.search')} enterKeyHint="search" />
          {search && (
            <button type="button" className="mx-search-x" onClick={() => onSearch('')} aria-label={t('mx.clear')}>
              <X size={14} weight="bold" />
            </button>
          )}
        </label>

        {!search && (
          <>
            <div className="mx-stories">
              {STORIES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`mx-story ${seen.has(s.id) ? 'seen' : ''}`}
                  onClick={() => openStory(s)}
                  aria-label={t(`mx.story.${s.id}`)}
                >
                  <span className="mx-story-card" style={{ background: s.bg }}>
                    <img src={`/stories/${s.id}.webp`} alt="" width="84" height="84" decoding="async" draggable="false" />
                  </span>
                </button>
              ))}
            </div>
            <p className="mx-tagline">{t('mx.tagline')}</p>
          </>
        )}
        <span className="mx-grabber" aria-hidden="true" />
      </section>

      {!search && (
        <>
          <div className="mx-cards">
            <button type="button" className="mx-card" onClick={() => onTab('projects')}>
              <span className="mx-card-head">
                <b className="mx-card-title">{t('hm.rail.projects')}</b>
                <ArrowUpRight size={17} weight="bold" />
              </span>
              <span className="mx-card-big">
                {before && <small>{before.trim()}</small>}
                <strong>{total}</strong>
                {after.trim() && <small>{after.trim()}</small>}
              </span>
              <span className="mx-spark" aria-hidden="true">
                {bars.map((h, i) => (
                  <i key={i} className={i === MONTHS - 1 ? 'now' : i === MONTHS - 2 ? 'prev' : ''} style={{ height: `${Math.round(h * 100)}%` }} />
                ))}
              </span>
              <span className="mx-pill">{t('mx.month', { n: month }).replace(/:\s*/, ' ')}</span>
            </button>
            <div className="mx-card mx-card-coin">
              <span className="mx-ring" aria-hidden="true" />
              <button type="button" className="mx-card-main" onClick={onCoins} title={t('coin.chipTitle')}>
                <b className="mx-card-title">QalamCoin</b>
                <span className="mx-card-big">
                  <strong>{coins == null ? '—' : som(coins)}</strong>
                </span>
                {coins != null && <span className="mx-card-sub">{t('mx.decks', { n: Math.floor(coins / deckCost) })}</span>}
              </button>
              <span className="mx-chips">
                <button type="button" className="mx-chip" onClick={() => onTab('promos')} aria-label={t('ak.friday.name')} title={t('ak.friday.name')}>
                  <Gift size={18} />
                  {gift?.canClaim && <span className="mx-dot" aria-hidden="true" />}
                </button>
                <button type="button" className="mx-chip" onClick={() => onTab('promos')} aria-label={t('ak.ref.name')} title={t('ak.ref.name')}>
                  <UserPlus size={18} />
                </button>
                <button type="button" className="mx-chip dark" onClick={onCoins} aria-label={t('coin.chipTitle')}>
                  <Plus size={18} weight="bold" />
                </button>
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/** Bottom tab bar on phones. «Menyu» opens the side panel with every section. */
export function TabBar({ tab, onTab, onCreate, onMenu, menuOpen, creating }) {
  const items = [
    { id: 'home', label: t('hm.rail.home'), icon: HouseSimple },
    { id: 'projects', label: t('hm.rail.projects'), icon: FolderSimple },
    { id: 'new' },
    { id: 'templates', label: t('hm.rail.templates'), icon: Layout },
    { id: 'menu', label: t('mx.menu'), icon: List },
  ]
  return (
    <nav className="mx-tabbar" aria-label={t('mx.menu')}>
      {items.map(({ id, label, icon: Icon }) => {
        if (id === 'new') {
          return (
            <button key={id} type="button" className={`mx-tab-new ${creating ? 'on' : ''}`} onClick={onCreate} aria-label={t('cs.new')}>
              <Plus size={26} weight="bold" />
            </button>
          )
        }
        const on = id === 'menu' ? menuOpen : !menuOpen && tab === id
        return (
          <button
            key={id}
            type="button"
            className={`mx-tab ${on ? 'on' : ''}`}
            onClick={() => (id === 'menu' ? onMenu() : onTab(id))}
            aria-current={on ? 'page' : undefined}
          >
            <Icon size={24} weight={on ? 'fill' : 'regular'} />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
