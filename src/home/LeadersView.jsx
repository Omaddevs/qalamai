// «Reyting»: the most active people on QalamAI this week / month / all time.
// A dark stage with a podium (crowns for the top three), the rest of the top 50 in a table, the
// user's own place with the way to the next one, how points are earned and last period's winners.
// Points are counted by the server (GET /leaders) from what really happened — nothing is faked here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Trophy, MagicWand, FilePlus, UserPlus, Timer, UsersThree, ArrowsClockwise, Sparkle, Crown as CrownIcon, ArrowUp, Lightning, SignIn, Medal, Gift, Info, Coins, Toolbox, Fire, CalendarCheck,
} from '@phosphor-icons/react'
import { api, apiUrl, currentUser, onUser } from '../api.js'
import { formatNumber, t } from '../i18n/index.js'
import { useCountdown } from '../promos.js'
import { CoinIcon } from '../components/Coins.jsx'
import './leaders.css'

const PERIODS = ['week', 'month', 'all']
const PERIOD_KEY = 'qalamai.lb.period'
const pad = (n) => String(n).padStart(2, '0')
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Numbers that run up to their value when they appear or change. */
function useCountUp(value, ms = 1100) {
  const [shown, setShown] = useState(reduced() ? value : 0)
  const from = useRef(0)
  useEffect(() => {
    if (reduced()) return setShown(value)
    const start = performance.now()
    const a = from.current
    let raf
    const step = (now) => {
      const p = Math.min(1, (now - start) / ms)
      const v = Math.round(a + (value - a) * (1 - Math.pow(1 - p, 3)))
      setShown(v)
      from.current = v
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}

const Count = ({ value }) => formatNumber(useCountUp(value))

function ago(iso) {
  if (!iso) return '—'
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return t('lb.ago.now')
  if (min < 60) return t('lb.ago.min', { n: min })
  if (min < 1440) return t('lb.ago.hour', { n: Math.floor(min / 60) })
  return t('lb.ago.day', { n: Math.floor(min / 1440) })
}

/* ── crowns: gold with a lime gem, silver, bronze ── */
const CROWNS = {
  1: { a: '#fff4b8', b: '#ffd23f', c: '#e09a00', d: '#a86a00', gem: ['#f2ffc4', '#c6f432', '#6f9400'] },
  2: { a: '#ffffff', b: '#dde3ec', c: '#a9b3c3', d: '#6f7a8c', gem: ['#d9fff0', '#4fe0a8', '#0f8f63'] },
  3: { a: '#ffe3c8', b: '#f0a86b', c: '#c46f33', d: '#7f4116', gem: ['#ffe0ef', '#ff7ab6', '#b0246a'] },
}

function Crown({ place }) {
  const c = CROWNS[place]
  const id = `lbc${place}`
  return (
    <svg className="lb-crown-svg" viewBox="0 0 120 92" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.a} />
          <stop offset="0.45" stopColor={c.b} />
          <stop offset="1" stopColor={c.c} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}g`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor={c.gem[0]} />
          <stop offset="0.5" stopColor={c.gem[1]} />
          <stop offset="1" stopColor={c.gem[2]} />
        </radialGradient>
      </defs>
      <path d="M17 64 L9 22 L37 43 L60 9 L83 43 L111 22 L103 64 Z" fill={`url(#${id}b)`} stroke={c.d} strokeWidth="2" strokeLinejoin="round" />
      <path d="M21 58 L15 30 L37 47 L60 15 L60 58 Z" fill={`url(#${id}s)`} opacity="0.55" />
      <rect x="15" y="61" width="90" height="17" rx="5" fill={`url(#${id}b)`} stroke={c.d} strokeWidth="2" />
      <rect x="20" y="64" width="80" height="4" rx="2" fill="#fff" opacity="0.45" />
      <circle cx="9" cy="21" r="6" fill={`url(#${id}b)`} stroke={c.d} strokeWidth="2" />
      <circle cx="111" cy="21" r="6" fill={`url(#${id}b)`} stroke={c.d} strokeWidth="2" />
      <circle cx="60" cy="8" r="7" fill={`url(#${id}b)`} stroke={c.d} strokeWidth="2" />
      <path d="M60 30 L72 40 L68 54 L52 54 L48 40 Z" fill={`url(#${id}g)`} stroke={c.d} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M60 30 L66 40 L60 44 L54 40 Z" fill="#fff" opacity="0.6" />
      <circle cx="33" cy="70" r="3.6" fill={`url(#${id}g)`} />
      <circle cx="87" cy="70" r="3.6" fill={`url(#${id}g)`} />
      <circle cx="60" cy="70" r="3.6" fill={`url(#${id}g)`} />
    </svg>
  )
}

/* ── avatar: the profile picture, or initials on a colour picked from the name ── */
const HUES = [86, 160, 200, 260, 320, 20, 40]
function Avatar({ p, size = 40 }) {
  const name = p?.name || t('lb.anon')
  const hue = HUES[[...name].reduce((a, ch) => a + ch.codePointAt(0), 0) % HUES.length]
  const letters = name.split(/\s+/).map((w) => [...w][0]).join('').slice(0, 2).toUpperCase()
  return (
    <span className="lb-ava" style={{ width: size, height: size, '--h': hue }}>
      {p?.avatarUrl ? <img src={apiUrl(p.avatarUrl)} alt="" loading="lazy" /> : <span style={{ fontSize: size * 0.38 }}>{letters}</span>}
    </span>
  )
}

const Level = ({ id }) => <span className={`lb-level lv-${id}`}>{t(`lb.level.${id}`)}</span>
const Name = ({ p }) => (
  <>
    {p.name || t('lb.anon')}
    {p.me && <em className="lb-you">{t('lb.you')}</em>}
  </>
)

function Seat({ p, place, prize }) {
  return (
    <div className={`lb-seat s${place} ${p ? '' : 'empty'} ${p?.me ? 'is-me' : ''}`}>
      <div className="lb-seat-who">
        <div className="lb-crown">
          <Crown place={place} />
        </div>
        <div className="lb-seat-ava">
          {p ? <Avatar p={p} size={place === 1 ? 84 : 68} /> : <span className="lb-ava ghost" style={{ width: place === 1 ? 84 : 68, height: place === 1 ? 84 : 68 }}>?</span>}
          <b className="lb-seat-rank">{place}</b>
        </div>
        <div className="lb-seat-name">{p ? <Name p={p} /> : t('lb.emptySeat')}</div>
        {p && (
          <div className="lb-seat-meta">
            <Level id={p.level} />
            <span className="lb-seat-pts">
              <Lightning size={13} weight="fill" /> <Count value={p.points} />
            </span>
          </div>
        )}
        {prize > 0 && (
          <span className="lb-seat-prize" title={t('lb.rules.prizeHint')}>
            <CoinIcon size={14} /> +{formatNumber(prize)}
          </span>
        )}
      </div>
      <div className="lb-block">
        <span className="lb-block-num">{place}</span>
        <span className="lb-block-shine" />
      </div>
    </div>
  )
}

function Countdown({ to }) {
  const c = useCountdown(to)
  return (
    <span className="lb-clock">
      {c.d > 0 && (
        <>
          <b>{c.d}</b>
          <small>{t('lb.daySuffix')}</small>
        </>
      )}
      <b>{pad(c.h)}</b>:<b>{pad(c.m)}</b>:<b>{pad(c.s)}</b>
    </span>
  )
}

/** "1 🪙 = 1 ⚡": how many coins make one point. */
const Ratio = ({ coins }) => (
  <span className="lb-ratio">
    {coins}
    <CoinIcon size={13} />=1<Lightning size={12} weight="fill" />
  </span>
)

/** Every way to earn points, with the server's numbers (defaults until the board arrives). */
function rules(data) {
  const P = { aiCoin: 1, buyCoins: 2, friend: 20, friendAi: 30, friendPay: 50, work: 3, tool: 1, day: 5, streak: 50, friday: 10, ...data?.points }
  const list = [
    { id: 'ai', icon: MagicWand, title: t('lb.rules.ai'), hint: t('lb.rules.aiHint'), value: <Ratio coins={P.aiCoin} /> },
    { id: 'buy', icon: Coins, title: t('lb.rules.buy'), hint: t('lb.rules.buyHint'), value: <Ratio coins={P.buyCoins} /> },
    { id: 'friend', icon: UserPlus, title: t('lb.rules.friend'), hint: t('lb.rules.friendSteps', { a: P.friend, b: P.friendAi, c: P.friendPay }), value: `+${P.friend + P.friendAi + P.friendPay}` },
    { id: 'work', icon: FilePlus, title: t('lb.rules.work'), hint: t('lb.rules.workHint', { n: data?.workDayCap ?? 10 }), value: `+${P.work}` },
    { id: 'tools', icon: Toolbox, title: t('lb.rules.tools'), hint: t('lb.rules.workHint', { n: data?.toolDayCap ?? 20 }), value: `+${P.tool}` },
    { id: 'day', icon: Fire, title: t('lb.rules.day'), hint: t('lb.rules.dayHint', { n: data?.streakDays ?? 7, bonus: P.streak }), value: `+${P.day}` },
    { id: 'friday', icon: CalendarCheck, title: t('lb.rules.friday'), hint: t('lb.rules.fridayHint'), value: `+${P.friday}` },
  ]
  if (data?.prizes) list.push({ id: 'prize', icon: Gift, title: t('lb.rules.prize'), hint: t('lb.rules.prizeHint'), value: `+${formatNumber(data.prizes[0])}` })
  return list
}

const PARTS = ['ai', 'buy', 'friends', 'works', 'tools', 'days', 'streak', 'friday']

/** The user's own points split by source: a stacked bar and a legend. */
function Parts({ me }) {
  const parts = me.parts
  const total = parts ? PARTS.reduce((n, k) => n + (parts[k] ?? 0), 0) : 0
  if (!total) return null
  const shown = PARTS.filter((k) => parts[k] > 0)
  return (
    <div className="lb-parts">
      <div className="lb-parts-head">
        <span>{t('lb.parts.title')}</span>
        {me.streakNow > 1 && <em>{t('lb.streak', { n: me.streakNow })}</em>}
      </div>
      <div className="lb-parts-bar">
        {shown.map((k) => (
          <i key={k} className={`p-${k}`} style={{ flexGrow: parts[k] }} title={`${t(`lb.part.${k}`)}: ${parts[k]}`} />
        ))}
      </div>
      <ul>
        {shown.map((k) => (
          <li key={k}>
            <i className={`p-${k}`} />
            {t(`lb.part.${k}`)} <b>{formatNumber(parts[k])}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

function MeCard({ me, top, prizes }) {
  if (!me)
    return (
      <div className="lb-card lb-me guest">
        <h3>{t('lb.me.title')}</h3>
        <p>{t('lb.me.guest')}</p>
        <a className="lb-btn lime" href="#/auth/login">
          <SignIn size={17} weight="bold" /> {t('lb.signIn')}
        </a>
      </div>
    )
  const ahead = me.rank > 1 ? top[me.rank - 2] : null
  const pct = !me.rank ? 0 : me.rank === 1 ? 100 : Math.max(6, Math.min(97, (me.points / (me.points + me.toNext)) * 100))
  return (
    <div className="lb-card lb-me">
      <div className="lb-me-head">
        <Avatar p={currentMe()} size={46} />
        <div>
          <h3>{t('lb.me.title')}</h3>
          <Level id={me.level} />
        </div>
        {me.rank ? (
          <div className="lb-me-rank">
            <small>#</small>
            {me.rank}
          </div>
        ) : (
          <Sparkle className="lb-me-spark" size={30} weight="duotone" />
        )}
      </div>
      <div className="lb-me-stats">
        <div><b><Count value={me.points} /></b><span>{t('lb.points')}</span></div>
        <div><b>{me.ai}</b><span>{t('lb.ai')}</span></div>
        <div><b>{me.works}</b><span>{t('lb.works')}</span></div>
        <div><b>{me.friends}</b><span>{t('lb.friends')}</span></div>
      </div>
      <Parts me={me} />
      <div className="lb-progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {prizes && me.rank && me.rank <= 3 && me.ai === 0 && (
        <p className="lb-me-warn">
          <Info size={15} weight="bold" /> {t('lb.prize.needAi')}
        </p>
      )}
      {me.prize > 0 && (
        <p className="lb-me-prize">
          <Gift size={15} weight="fill" /> {t('lb.prize.yours', { n: formatNumber(me.prize) })}
        </p>
      )}
      <p className="lb-me-hint">
        {!me.rank ? (
          t('lb.me.join')
        ) : me.rank === 1 ? (
          <><CrownIcon size={15} weight="fill" /> {t('lb.me.first')}</>
        ) : (
          <><ArrowUp size={14} weight="bold" /> {t('lb.me.next', { n: formatNumber(me.toNext), rank: me.rank - 1 })}{ahead?.name ? ` · ${ahead.name}` : ''}</>
        )}
      </p>
    </div>
  )
}

// the signed-in user's own name and picture for the "Siz" card
function currentMe() {
  const u = currentUser()
  return { name: u?.name, avatarUrl: u?.avatarUrl }
}

export default function LeadersView({ onCreate, onTab }) {
  const [period, setPeriod] = useState(() => {
    const p = sessionStorage.getItem(PERIOD_KEY)
    return PERIODS.includes(p) ? p : 'week'
  })
  const [boards, setBoards] = useState({})
  const [error, setError] = useState(false)
  const [, setMe] = useState(currentUser)
  useEffect(() => onUser(setMe), [])

  const load = useCallback((p) => {
    setError(false)
    api.get(`/leaders?period=${p}`).then(
      (b) => setBoards((all) => ({ ...all, [p]: b })),
      () => setError(true),
    )
  }, [])
  useEffect(() => {
    sessionStorage.setItem(PERIOD_KEY, period)
    load(period)
    const id = setInterval(() => document.visibilityState === 'visible' && load(period), 60_000)
    return () => clearInterval(id)
  }, [period, load])

  const data = boards[period]
  const top = data?.top ?? []
  const podium = [top[1], top[0], top[2]]
  const rest = top.slice(3)
  const sparks = useMemo(() => Array.from({ length: 22 }, (_, i) => ({ l: (i * 37) % 100, t: (i * 53) % 90, d: (i % 7) * 0.6, s: 2 + (i % 3) })), [])

  if (error && !data)
    return (
      <div className="lb">
        <div className="lb-card lb-error">
          <p>{t('lb.error')}</p>
          <button className="lb-btn" onClick={() => load(period)}>
            <ArrowsClockwise size={16} weight="bold" /> {t('lb.retry')}
          </button>
        </div>
      </div>
    )

  return (
    <div className="lb">
      {/* ───── stage ───── */}
      <section className="lb-stage">
        <div className="lb-rays" aria-hidden="true" />
        <div className="lb-glow" aria-hidden="true" />
        <div className="lb-sparks" aria-hidden="true">
          {sparks.map((s, i) => (
            <i key={i} style={{ left: `${s.l}%`, top: `${s.t}%`, animationDelay: `${s.d}s`, width: s.s, height: s.s }} />
          ))}
        </div>

        <header className="lb-top">
          <div className="lb-title">
            <span className="lb-title-tile">
              <Trophy size={26} weight="duotone" />
            </span>
            <div>
              <h1>{t('lb.title')}</h1>
              <p>{t('lb.sub')}</p>
            </div>
          </div>
          <div className="lb-seg" role="tablist" style={{ '--i': PERIODS.indexOf(period) }}>
            <span className="lb-seg-pill" aria-hidden="true" />
            {PERIODS.map((p) => (
              <button key={p} role="tab" aria-selected={p === period} className={p === period ? 'on' : ''} onClick={() => setPeriod(p)}>
                {t(`lb.${p}`)}
              </button>
            ))}
          </div>
        </header>

        <div className="lb-chips">
          <span className="lb-chip">
            <Timer size={15} weight="bold" />
            {data?.endsAt ? (
              <>
                {t('lb.endsIn')} <Countdown to={data.endsAt} />
              </>
            ) : (
              t('lb.allTime')
            )}
          </span>
          {data?.prizes && (
            <span className="lb-chip prize">
              <Gift size={15} weight="fill" />
              {t('lb.prizeChip')} <b>{data.prizes.map((n) => formatNumber(n)).join(' · ')}</b>
              <CoinIcon size={14} />
            </span>
          )}
          <span className="lb-chip">
            <UsersThree size={15} weight="bold" />
            {t('lb.players')} <b>{data ? formatNumber(data.players) : '…'}</b>
          </span>
        </div>

        <div className={`lb-podium ${data ? 'ready' : ''}`} key={period}>
          {podium.map((p, i) => (
            <Seat key={i} p={p} place={[2, 1, 3][i]} prize={p ? p.prize : data?.prizes?.[[1, 0, 2][i]]} />
          ))}
        </div>
      </section>

      {/* ───── table + side ───── */}
      <div className="lb-body">
        <section className="lb-card lb-table">
          <div className="lb-table-head">
            <h2>
              <Medal size={20} weight="duotone" /> {t('lb.top')}
            </h2>
            <span className="lb-privacy">{t('lb.privacy')}</span>
          </div>
          {data && !top.length ? (
            <div className="lb-empty">
              <span className="lb-empty-tile">
                <Sparkle size={30} weight="duotone" />
              </span>
              <h3>{t('lb.empty.title')}</h3>
              <p>{t('lb.empty.text')}</p>
              <button className="lb-btn lime" onClick={onCreate}>
                <MagicWand size={17} weight="bold" /> {t('lb.create')}
              </button>
            </div>
          ) : (
            <div className="lb-rows" role="table">
              <div className="lb-row lb-row-head" role="row">
                <span role="columnheader">{t('lb.place')}</span>
                <span role="columnheader">{t('lb.user')}</span>
                <span role="columnheader" className="c-n">{t('lb.ai')}</span>
                <span role="columnheader" className="c-n">{t('lb.works')}</span>
                <span role="columnheader" className="c-n">{t('lb.friends')}</span>
                <span role="columnheader" className="c-ago">{t('lb.active')}</span>
                <span role="columnheader" className="c-pts">{t('lb.points')}</span>
              </div>
              {!data &&
                Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="lb-row skeleton" aria-hidden="true">
                    <span /><span /><span /><span /><span /><span /><span />
                  </div>
                ))}
              {(top.length <= 3 ? top : rest).map((p, i) => (
                <div key={`${period}-${p.rank}`} role="row" className={`lb-row ${p.me ? 'is-me' : ''} ${p.rank <= 3 ? `top${p.rank}` : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 40}ms` }}>
                  <span className="c-rank" role="cell">
                    <Trophy size={15} weight="duotone" />
                    {p.rank}
                  </span>
                  <span className="c-user" role="cell">
                    <Avatar p={p} size={36} />
                    <span className="c-user-text">
                      <b><Name p={p} /></b>
                      <Level id={p.level} />
                    </span>
                  </span>
                  <span className="c-n" role="cell" data-label={t('lb.ai')}>{p.ai}</span>
                  <span className="c-n" role="cell" data-label={t('lb.works')}>{p.works}</span>
                  <span className="c-n" role="cell" data-label={t('lb.friends')}>{p.friends}</span>
                  <span className="c-ago" role="cell">{ago(p.lastAt)}</span>
                  <span className="c-pts" role="cell">
                    {p.prize > 0 && (
                      <i className="lb-row-prize" title={t('lb.rules.prizeHint')}>
                        <Gift size={12} weight="fill" />+{formatNumber(p.prize)}
                      </i>
                    )}
                    <Lightning size={14} weight="fill" />
                    {formatNumber(p.points)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="lb-side">
          {data && <MeCard me={data.me} top={top} prizes={data.prizes} />}

          <div className="lb-card lb-rules">
            <h3>{t('lb.rules.title')}</h3>
            <ul>
              {rules(data).map((r) => (
                <li key={r.id}>
                  <span className={`lb-rule-ico ${r.id}`}><r.icon size={19} weight="duotone" /></span>
                  <span><b>{r.title}</b><small>{r.hint}</small></span>
                  <em>{r.value}</em>
                </li>
              ))}
            </ul>
            <div className="lb-rules-cta">
              <button className="lb-btn lime" onClick={onCreate}>
                <MagicWand size={17} weight="bold" /> {t('lb.create')}
              </button>
              <button className="lb-btn" onClick={() => onTab('promos')}>
                <UserPlus size={17} weight="bold" /> {t('lb.invite')}
              </button>
            </div>
          </div>

          {data?.winners?.length > 0 && (
            <div className="lb-card lb-winners">
              <h3>{t(`lb.winners.${period}`)}</h3>
              {data.winners.map((p, i) => (
                <div key={i} className={`lb-winner w${i + 1} ${p.me ? 'is-me' : ''}`}>
                  <span className="lb-winner-medal">{i + 1}</span>
                  <Avatar p={p} size={34} />
                  <b><Name p={p} /></b>
                  {p.prize > 0 ? (
                    <span className="lb-winner-prize"><CoinIcon size={14} /> +{formatNumber(p.prize)}</span>
                  ) : (
                    <span className="lb-winner-pts">{formatNumber(p.points)}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
