// New Year song: a small, quiet player card that plays a holiday song after signing in.
//
// It plays only in the holiday season (the snow's season, 1 December – 15 January), once a day, and
// right after the user signs in or signs up. The volume starts low; the card has play/pause, a volume
// slider, minimise (pauses), close (stops for today) and «don't play this season».
//
// The song is the official YouTube video, played through YouTube's own embedded player, which stays
// visible while it plays (YouTube's rules forbid hiding it). The card lives on document.body, outside
// React, so the song goes on while the user moves between the home page and the editor.
//
// Browsers let a page start sound only after the user has clicked on it. After the e-mail / Telegram
// sign-in that click has happened, so the song starts by itself. After Google's sign-in the page is
// new: if the browser holds the sound back, the card says so and the next click anywhere starts it.
import { inSnowSeason } from './theme.js'
import { t } from './i18n/index.js'
import './carol.css'

const VIDEO = 'E8gmARGvPlI'
const SONG = 'Wham! — Last Christmas'
const START_VOLUME = 18
const DAY_KEY = 'qalamai.carol.day'
const OFF_KEY = 'qalamai.carol.off' // the season (year it started) it was switched off for
const VOL_KEY = 'qalamai.carol.vol'
const ARM_KEY = 'qalamai.carol.armed' // sessionStorage: set when the user signs in

const ls = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}
const ss = {
  get: (k) => { try { return sessionStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { sessionStorage.setItem(k, v) } catch { /* private mode */ } },
  del: (k) => { try { sessionStorage.removeItem(k) } catch { /* private mode */ } },
}

const today = () => new Date().toISOString().slice(0, 10)
// December and early January belong to one season, named by December's year
const season = (d = new Date()) => String(d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear())

/** Call when the user has just signed in or signed up (before any redirect). */
export function armCarol() {
  if (inSnowSeason()) ss.set(ARM_KEY, '1')
}

let card = null // the mounted card's controller

/** Call with whether a signed-in app page is on screen (App.jsx). */
export function carolScope(signedIn) {
  if (!signedIn) {
    card?.destroy()
    return
  }
  if (card || !inSnowSeason() || ls.get(OFF_KEY) === season()) return
  if (window.Telegram?.WebApp?.initData) return // not inside the Telegram Mini App
  const armed = ss.get(ARM_KEY) === '1'
  if (!armed && ls.get(DAY_KEY) === today()) return
  ss.del(ARM_KEY)
  ls.set(DAY_KEY, today())
  card = mount()
}

/* ───────── YouTube IFrame API ───────── */

let apiReady = null
function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiReady) return apiReady
  apiReady = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      resolve(window.YT)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => {
      apiReady = null
      reject(new Error('youtube'))
    }
    document.head.appendChild(s)
  })
  return apiReady
}

/* ───────── the card ───────── */

const ICON = {
  play: '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M232.4 114.5 88.3 26.4A15.9 15.9 0 0 0 64 40v176a15.9 15.9 0 0 0 24.3 13.6l144.1-88.1a15.8 15.8 0 0 0 0-27Z"/></svg>',
  pause: '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M216 48v160a16 16 0 0 1-16 16h-40a16 16 0 0 1-16-16V48a16 16 0 0 1 16-16h40a16 16 0 0 1 16 16ZM96 32H56a16 16 0 0 0-16 16v160a16 16 0 0 0 16 16h40a16 16 0 0 0 16-16V48a16 16 0 0 0-16-16Z"/></svg>',
  vol: '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M155.5 24.8a8 8 0 0 0-8.4.9L77.3 80H32a16 16 0 0 0-16 16v64a16 16 0 0 0 16 16h45.3l69.8 54.3A8 8 0 0 0 160 224V32a8 8 0 0 0-4.5-7.2ZM192 96a8 8 0 0 1 6 2.7 44 44 0 0 1 0 58.6 8 8 0 1 1-12-10.6 28 28 0 0 0 0-37.4A8 8 0 0 1 192 96Zm56 32a87.9 87.9 0 0 1-22.4 58.7 8 8 0 0 1-11.9-10.7 72 72 0 0 0 0-96 8 8 0 0 1 11.9-10.7A87.9 87.9 0 0 1 248 128Z"/></svg>',
  mute: '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M155.5 24.8a8 8 0 0 0-8.4.9L77.3 80H32a16 16 0 0 0-16 16v64a16 16 0 0 0 16 16h45.3l69.8 54.3A8 8 0 0 0 160 224V32a8 8 0 0 0-4.5-7.2Zm93.2 128.6a8 8 0 0 1-11.3 11.3L216 143.3l-21.4 21.4a8 8 0 0 1-11.3-11.3l21.4-21.4-21.4-21.4a8 8 0 0 1 11.3-11.3l21.4 21.4 21.4-21.4a8 8 0 0 1 11.3 11.3L227.3 132Z"/></svg>',
  min: '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M224 128a8 8 0 0 1-8 8H40a8 8 0 0 1 0-16h176a8 8 0 0 1 8 8Z"/></svg>',
  close: '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M205.7 194.3a8 8 0 0 1-11.4 11.4L128 139.3l-66.3 66.4a8 8 0 0 1-11.4-11.4l66.4-66.3-66.4-66.3a8 8 0 0 1 11.4-11.4l66.3 66.4 66.3-66.4a8 8 0 0 1 11.4 11.4L139.3 128Z"/></svg>',
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function mount() {
  const root = document.createElement('div')
  root.className = 'carol'
  root.setAttribute('role', 'region')
  root.setAttribute('aria-label', t('carol.title'))
  root.innerHTML = `
    <div class="carol-card">
      <div class="carol-head">
        <span class="carol-tree" aria-hidden="true">🎄</span>
        <span class="carol-title">${esc(t('carol.title'))}</span>
        <button class="carol-ibtn" data-act="min" title="${esc(t('carol.min'))}" aria-label="${esc(t('carol.min'))}">${ICON.min}</button>
        <button class="carol-ibtn" data-act="close" title="${esc(t('carol.close'))}" aria-label="${esc(t('carol.close'))}">${ICON.close}</button>
      </div>
      <div class="carol-screen"><div class="carol-yt"></div></div>
      <div class="carol-blocked" hidden>${esc(t('carol.tap'))}</div>
      <div class="carol-bar">
        <button class="carol-play" data-act="toggle" aria-label="${esc(t('carol.play'))}">${ICON.play}</button>
        <div class="carol-song">
          <b>${esc(SONG)}</b>
          <span class="carol-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        </div>
        <button class="carol-ibtn" data-act="mute" aria-label="${esc(t('carol.mute'))}" title="${esc(t('carol.mute'))}">${ICON.vol}</button>
        <input class="carol-vol" type="range" min="0" max="100" step="1" aria-label="${esc(t('carol.volume'))}" />
      </div>
      <button class="carol-never" data-act="never">${esc(t('carol.never'))}</button>
    </div>
    <button class="carol-pill" data-act="open" hidden>
      <span aria-hidden="true">🎄</span><span>${esc(SONG)}</span>${ICON.play}
    </button>`
  document.body.appendChild(root)

  const $ = (s) => root.querySelector(s)
  const playBtn = $('.carol-play')
  const muteBtn = $('[data-act=mute]')
  const vol = $('.carol-vol')
  const blocked = $('.carol-blocked')

  let player = null
  let playing = false
  let userPaused = false
  let muted = false
  let volume = Math.min(100, Math.max(0, Number(ls.get(VOL_KEY)) || START_VOLUME))
  let gone = false
  let checkTimer = 0
  vol.value = String(volume)
  vol.style.setProperty('--v', `${volume}%`)

  requestAnimationFrame(() => root.classList.add('in'))

  const render = () => {
    root.classList.toggle('playing', playing)
    playBtn.innerHTML = playing ? ICON.pause : ICON.play
    playBtn.setAttribute('aria-label', t(playing ? 'carol.pause' : 'carol.play'))
    muteBtn.innerHTML = muted || volume === 0 ? ICON.mute : ICON.vol
    const ml = t(muted ? 'carol.unmute' : 'carol.mute')
    muteBtn.setAttribute('aria-label', ml)
    muteBtn.title = ml
  }

  // the first click on the page after a held-back start plays the song (the click allows sound)
  const onFirstClick = (e) => {
    if (root.contains(e.target)) return
    document.removeEventListener('pointerdown', onFirstClick, true)
    if (!userPaused && !playing && !root.classList.contains('mini')) player?.playVideo?.()
  }

  const play = () => {
    userPaused = false
    player?.playVideo?.()
  }
  const pause = () => {
    userPaused = true
    player?.pauseVideo?.()
  }

  const destroy = () => {
    if (gone) return
    gone = true
    clearTimeout(checkTimer)
    document.removeEventListener('pointerdown', onFirstClick, true)
    root.classList.remove('in')
    root.classList.add('out')
    setTimeout(() => {
      try { player?.destroy?.() } catch { /* already gone */ }
      root.remove()
    }, 260)
    if (card === ctl) card = null
  }

  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act
    if (!act) return
    if (act === 'toggle') (playing ? pause : play)()
    else if (act === 'mute') {
      muted = !muted
      if (muted) player?.mute?.()
      else {
        if (volume === 0) {
          volume = START_VOLUME
          vol.value = String(volume)
          vol.style.setProperty('--v', `${volume}%`)
          player?.setVolume?.(volume)
        }
        player?.unMute?.()
      }
      render()
    } else if (act === 'min') {
      // YouTube's player may not play out of sight: the small pill pauses it
      pause()
      root.classList.add('mini')
      $('.carol-pill').hidden = false
    } else if (act === 'open') {
      root.classList.remove('mini')
      $('.carol-pill').hidden = true
      play()
    } else if (act === 'close') destroy()
    else if (act === 'never') {
      ls.set(OFF_KEY, season())
      destroy()
    }
  })

  vol.addEventListener('input', () => {
    volume = Number(vol.value)
    vol.style.setProperty('--v', `${volume}%`)
    ls.set(VOL_KEY, String(volume))
    player?.setVolume?.(volume)
    if (muted && volume > 0) {
      muted = false
      player?.unMute?.()
    }
    render()
  })

  render()

  loadApi()
    .then((YT) => {
      if (gone) return
      player = new YT.Player($('.carol-yt'), {
        host: 'https://www.youtube-nocookie.com',
        videoId: VIDEO,
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, controls: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, fs: 0 },
        events: {
          onReady: (e) => {
            e.target.setVolume(volume)
            e.target.unMute()
            e.target.playVideo()
            // the browser held the sound back: say so, and start on the next click
            checkTimer = setTimeout(() => {
              const s = e.target.getPlayerState?.()
              if (!gone && s !== YT.PlayerState.PLAYING && s !== YT.PlayerState.BUFFERING && !userPaused) {
                blocked.hidden = false
                document.addEventListener('pointerdown', onFirstClick, true)
              }
            }, 2200)
          },
          onStateChange: (e) => {
            playing = e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING
            if (playing) {
              blocked.hidden = true
              muted = e.target.isMuted?.() ?? muted
            }
            if (e.data === YT.PlayerState.ENDED) destroy()
            render()
          },
          onError: () => destroy(),
        },
      })
    })
    .catch(() => destroy())

  const ctl = { destroy }
  return ctl
}
