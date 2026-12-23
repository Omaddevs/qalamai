// Winter on the home hero: snow falls, settles on the top edge of the composer, and can be played with.
//
//  • press on the snow that lies on the composer and drag sideways: a snowball forms and grows as it
//    rolls, taking the snow it passes over;
//  • lift it up and let go: it falls — onto the composer, onto another ball, or to the bottom of the hero;
//  • a smaller ball put on a bigger one becomes a snowman (face and carrot nose; with three: hat, lime
//    scarf, buttons and stick arms);
//  • double-click a ball to break it back into snow.
//
// One <canvas> over the hero, which takes no pointer events: the hero listens and only takes the press
// when it starts on snow or on a ball, so the page works as before everywhere else.
import { useEffect, useRef } from 'react'
import { t } from '../i18n/index.js'
import { useTheme } from '../theme.js'
import './snow.css'

const BIN = 3 // px of composer edge per pile column
const PILE_MAX = 15 // the deepest the snow gets on the edge
const BALL_MAX = 46
const GRAVITY = 1600 // px/s²
const HINT_KEY = 'qalamai.snow.played'

export default function Snow({ root }) {
  const { snow, theme } = useTheme()
  const canvas = useRef(null)
  const dark = theme === 'dark'
  const darkRef = useRef(dark)
  darkRef.current = dark

  useEffect(() => {
    if (!snow) return
    const hero = root.current
    const cv = canvas.current
    if (!hero || !cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const reduced = matchMedia?.('(prefers-reduced-motion: reduce)').matches

    let W = 0
    let H = 0
    let dpr = 1
    let raf = 0
    let last = performance.now()
    let visible = true
    let flakes = []
    let pile = new Float32Array(0)
    let pileW = 0
    let comp = null // composer box in hero coordinates
    const balls = []
    let held = null // { ball, dx, dy, px, py, lastX }
    let nextId = 1
    let played = (() => {
      try {
        return !!localStorage.getItem(HINT_KEY)
      } catch {
        return true
      }
    })()
    let cheer = null // { x, y, t } — «snowman!» bubble
    const cheered = new Set()

    // ───── geometry ─────
    const measure = () => {
      const hr = hero.getBoundingClientRect()
      const c = hero.querySelector('.hx-composer')
      if (c) {
        const r = c.getBoundingClientRect()
        comp = { x: r.left - hr.left, y: r.top - hr.top, w: r.width, h: r.height, rad: Math.min(24, r.height / 2) }
      } else comp = null
      return hr
    }

    const resize = () => {
      const hr = measure()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      W = Math.round(hr.width)
      H = Math.round(hr.height)
      cv.width = W * dpr
      cv.height = H * dpr
      cv.style.width = `${W}px`
      cv.style.height = `${H}px`
      const want = Math.round(Math.min(150, (W * H) / 7000) * (reduced ? 0.3 : 1))
      while (flakes.length < want) flakes.push(newFlake(true))
      flakes.length = want
      fitPile()
    }

    /** The pile follows the composer's width; a resize keeps its shape. */
    function fitPile() {
      if (!comp) return
      const n = Math.max(2, Math.ceil(comp.w / BIN))
      if (n === pile.length) return
      const old = pile
      pile = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        if (old.length) pile[i] = old[Math.min(old.length - 1, Math.floor((i / n) * old.length))]
        else pile[i] = 3 + 2.5 * Math.sin(i * 0.21) + 1.5 * Math.sin(i * 0.057 + 1) + Math.random() // starts lightly covered
      }
      pileW = comp.w
    }

    function newFlake(anywhere) {
      const z = Math.random() // depth: far flakes are small, slow, faint
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : -6 - Math.random() * 40,
        r: 0.8 + z * 2.2,
        vy: 18 + z * 42,
        ph: Math.random() * Math.PI * 2,
        sw: 0.4 + Math.random() * 0.9,
        a: 0.35 + z * 0.6,
      }
    }

    // ───── the pile ─────
    /** Edge taper: the corners of the composer are round, snow thins out there. */
    const taper = (i) => {
      const x = i * BIN
      const e = Math.min(x, pileW - x)
      return Math.max(0, Math.min(1, (e - (comp?.rad ?? 20) * 0.35) / ((comp?.rad ?? 20) * 0.9)))
    }
    const pileAt = (x) => {
      if (!comp) return 0
      const i = Math.floor((x - comp.x) / BIN)
      if (i < 0 || i >= pile.length) return 0
      return pile[i] * taper(i)
    }
    const onComp = (x) => comp && x > comp.x + comp.rad * 0.4 && x < comp.x + comp.w - comp.rad * 0.4

    function deposit(x, amount) {
      const i = Math.floor((x - comp.x) / BIN)
      if (i < 0 || i >= pile.length) return
      for (let k = -2; k <= 2; k++) {
        const j = i + k
        if (j < 0 || j >= pile.length) continue
        pile[j] = Math.min(PILE_MAX, pile[j] + amount * (k === 0 ? 1 : 0.5 / Math.abs(k)))
      }
    }

    /** Rolling takes the snow under the ball; returns how much was taken. */
    function scoop(x, r) {
      if (!comp) return 0
      let got = 0
      const from = Math.floor((x - r * 0.7 - comp.x) / BIN)
      const to = Math.floor((x + r * 0.7 - comp.x) / BIN)
      for (let j = Math.max(0, from); j <= Math.min(pile.length - 1, to); j++) {
        const take = Math.min(pile[j], 0.9)
        pile[j] -= take
        got += take * taper(j)
      }
      return got
    }

    // ───── balls ─────
    /** Where a ball of radius r at x comes to rest (its centre y), and on what. */
    function supportOf(ball) {
      let best = H - 3 - ball.r
      let on = null
      if (onComp(ball.x)) {
        const y = comp.y - pileAt(ball.x) * 0.6 - ball.r + 2
        if (y < best && ball.y <= comp.y + 4) {
          best = y
          on = 'comp'
        }
      }
      for (const b of balls) {
        if (b === ball || b.y <= ball.y || b.held) continue
        const dx = Math.abs(b.x - ball.x)
        if (dx > b.r * 0.62) continue
        const y = b.y - (b.r + ball.r) * 0.8
        if (y < best && ball.y <= b.y - b.r * 0.3) {
          best = y
          on = b
        }
      }
      return { y: best, on }
    }

    function hitBall(x, y) {
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i]
        if ((b.x - x) ** 2 + (b.y - y) ** 2 <= (b.r + 6) ** 2) return b
      }
      return null
    }
    const hitPile = (x, y) => comp && onComp(x) && y > comp.y - pileAt(x) - 12 && y < comp.y + 8 && pileAt(x) > 1.2

    function breakBall(b) {
      balls.splice(balls.indexOf(b), 1)
      if (onComp(b.x)) {
        const amount = (b.r * b.r) / 60
        for (let k = -6; k <= 6; k++) deposit(b.x + k * BIN * 2, amount / 6)
      }
      for (let i = 0; i < 14; i++) {
        flakes.push({ x: b.x + (Math.random() - 0.5) * b.r, y: b.y + (Math.random() - 0.5) * b.r, r: 1.2 + Math.random() * 1.6, vy: -60 - Math.random() * 90, ph: 0, sw: 0.4, a: 0.9, burst: true })
      }
    }

    /** Snowmen: chains of resting balls, each smaller than the one under it. */
    function snowmen() {
      const out = []
      for (const b of balls) {
        if (!b.on || typeof b.on !== 'object' || b.held || b.vy) continue
        if (balls.some((c) => c.on === b)) continue // not the top
        const chain = [b]
        let cur = b
        while (cur.on && typeof cur.on === 'object' && chain.length < 3) {
          if (cur.on.r < cur.r * 0.95) break
          chain.push(cur.on)
          cur = cur.on
        }
        if (chain.length >= 2) out.push(chain)
      }
      return out
    }

    // ───── input ─────
    const local = (e) => {
      const hr = hero.getBoundingClientRect()
      return { x: e.clientX - hr.left, y: e.clientY - hr.top }
    }

    const grab = (p) => {
      const b = hitBall(p.x, p.y)
      if (b) {
        // taking a ball from a stack lets the ones on it fall
        b.held = true
        b.vy = 0
        b.on = null
        balls.splice(balls.indexOf(b), 1)
        balls.push(b)
        held = { ball: b, dx: b.x - p.x, dy: b.y - p.y, lastX: p.x }
        return true
      }
      if (hitPile(p.x, p.y)) {
        const ball = { id: nextId++, x: p.x, y: comp.y - pileAt(p.x) * 0.6 - 4, r: 4, rot: 0, vy: 0, held: true, on: null }
        scoop(p.x, 6)
        balls.push(ball)
        held = { ball, dx: 0, dy: 0, lastX: p.x }
        if (balls.length > 9) balls.shift() // keep the scene light
        if (!played) {
          played = true
          try {
            localStorage.setItem(HINT_KEY, '1')
          } catch {
            /* private mode */
          }
        }
        return true
      }
      return false
    }

    const move = (p) => {
      if (!held) return
      const b = held.ball
      const nx = p.x + held.dx
      const dx = nx - held.lastX
      held.lastX = nx
      b.x = Math.max(b.r, Math.min(W - b.r, nx))
      const surface = onComp(b.x) ? comp.y - pileAt(b.x) * 0.6 - b.r + 2 : Infinity
      const want = p.y + held.dy
      // close to the edge the ball rolls on the snow and grows; higher up it is carried
      if (want >= surface - 10) {
        b.y = surface
        const got = scoop(b.x, b.r)
        if (got && b.r < BALL_MAX) b.r = Math.min(BALL_MAX, Math.sqrt(b.r * b.r + got * 7))
        b.rot += dx / Math.max(4, b.r)
      } else {
        b.y = Math.max(b.r, Math.min(H - b.r, want))
        b.rot += dx / Math.max(8, b.r * 2)
      }
    }

    const release = () => {
      if (!held) return
      held.ball.held = false
      held.ball.vy = 1
      held = null
      hero.classList.remove('snow-grabbing')
    }

    const onDown = (e) => {
      if (e.button > 0 || held) return
      if (e.target.closest?.('button, input, textarea, a, select, [role=menu], .popover')) return
      const p = local(e)
      if (!grab(p)) return
      e.preventDefault()
      e.stopPropagation()
      hero.classList.add('snow-grabbing')
      try {
        hero.setPointerCapture?.(e.pointerId)
      } catch {
        /* the pointer is gone already */
      }
    }
    const onMove = (e) => {
      const p = local(e)
      if (held) {
        e.preventDefault()
        move(p)
        return
      }
      if (e.pointerType === 'mouse') hero.classList.toggle('snow-grab', !!(hitBall(p.x, p.y) || hitPile(p.x, p.y)))
    }
    const onUp = () => release()
    const onDbl = (e) => {
      const p = local(e)
      const b = hitBall(p.x, p.y)
      if (!b) return
      e.preventDefault()
      breakBall(b)
    }
    // touch: a press on snow must not scroll the page
    const onTouch = (e) => {
      const tt = e.touches[0]
      if (!tt) return
      const hr = hero.getBoundingClientRect()
      const x = tt.clientX - hr.left
      const y = tt.clientY - hr.top
      if (held || hitBall(x, y) || hitPile(x, y)) e.preventDefault()
    }
    const onTouchMove = (e) => held && e.preventDefault()

    hero.addEventListener('pointerdown', onDown, true)
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerup', onUp)
    hero.addEventListener('pointercancel', onUp)
    hero.addEventListener('dblclick', onDbl)
    hero.addEventListener('touchstart', onTouch, { passive: false })
    hero.addEventListener('touchmove', onTouchMove, { passive: false })

    // ───── simulation ─────
    function step(dt, now) {
      measure()
      if (comp && Math.abs(comp.w - pileW) > 1) fitPile()
      const wind = Math.sin(now / 5200) * 14 + Math.sin(now / 1700) * 4

      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i]
        if (f.burst) {
          f.vy += GRAVITY * 0.35 * dt
          f.y += f.vy * dt
          f.x += Math.sin(f.ph++) * 0.6
          f.a -= dt * 1.2
          if (f.a <= 0) flakes.splice(i, 1)
          continue
        }
        f.ph += dt * f.sw * 2
        f.y += f.vy * dt
        f.x += (wind * (0.4 + f.r / 3) + Math.sin(f.ph) * 10 * f.sw) * dt
        if (f.x < -10) f.x = W + 8
        else if (f.x > W + 10) f.x = -8
        // lands on the composer's edge
        if (comp && onComp(f.x) && f.y >= comp.y - pileAt(f.x) - 1 && f.y <= comp.y + 6) {
          deposit(f.x, f.r * 0.16)
          Object.assign(f, newFlake(false))
          continue
        }
        // lands on a ball (melts into it)
        let gone = false
        for (const b of balls) {
          if ((b.x - f.x) ** 2 + (b.y - f.y) ** 2 < b.r * b.r) {
            gone = true
            break
          }
        }
        if (gone || f.y > H + 6) Object.assign(f, newFlake(false))
      }

      // the snow settles: neighbouring columns even out a little
      if (pile.length > 2) {
        for (let k = 0; k < 2; k++) {
          const j = 1 + Math.floor(Math.random() * (pile.length - 2))
          const avg = (pile[j - 1] + pile[j] + pile[j + 1]) / 3
          pile[j] += (avg - pile[j]) * 0.5
        }
      }

      // balls: lowest first, so a stack settles from the bottom up
      const order = [...balls].sort((a, b) => b.y - a.y)
      for (const b of order) {
        if (b.held) continue
        const s = supportOf(b)
        if (b.y < s.y - 0.5) {
          b.vy = (b.vy || 0) + GRAVITY * dt
          b.y = Math.min(s.y, b.y + b.vy * dt)
          b.on = null
          if (b.y >= s.y) {
            b.y = s.y
            b.vy = 0
            b.on = s.on
          }
        } else {
          b.y = s.y
          b.vy = 0
          b.on = s.on
          // off-centre on another ball: it rolls down that side
          if (s.on && typeof s.on === 'object') {
            const dx = b.x - s.on.x
            if (Math.abs(dx) > s.on.r * 0.4) {
              b.x += Math.sign(dx) * 30 * dt
              b.rot += (Math.sign(dx) * 30 * dt) / b.r
            }
          }
        }
      }

      for (const chain of snowmen()) {
        const key = chain.map((b) => b.id).join('-')
        if (!cheered.has(key) && chain.length >= 2) {
          cheered.add(key)
          cheer = { x: chain[0].x, y: chain[0].y - chain[0].r - 34, t: now, three: chain.length >= 3 }
        }
      }
    }

    // ───── drawing ─────
    function draw(now) {
      const dk = darkRef.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      // falling snow
      for (const f of flakes) {
        ctx.globalAlpha = Math.max(0, f.a)
        ctx.fillStyle = dk ? '#ffffff' : '#9fb3cc'
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // the pile on the composer's edge
      if (comp && pile.length) {
        ctx.save()
        // only where the edge is flat: the round corners stay bare
        let a = 0
        let z = pile.length - 1
        while (a < z && taper(a) <= 0) a++
        while (z > a && taper(z) <= 0) z--
        ctx.beginPath()
        ctx.moveTo(comp.x + a * BIN, comp.y + 1.5)
        for (let i = a; i <= z; i++) {
          const h = pile[i] * taper(i)
          ctx.lineTo(comp.x + i * BIN + BIN / 2, comp.y + 1.5 - h)
        }
        ctx.lineTo(comp.x + (z + 1) * BIN, comp.y + 1.5)
        ctx.closePath()
        const g = ctx.createLinearGradient(0, comp.y - PILE_MAX, 0, comp.y + 3)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(1, dk ? '#dfe6ef' : '#eef2f8')
        ctx.shadowColor = dk ? 'rgba(255,255,255,0.18)' : 'rgba(110,135,170,0.35)'
        ctx.shadowBlur = dk ? 10 : 6
        ctx.shadowOffsetY = dk ? 0 : 1
        ctx.fillStyle = g
        ctx.fill()
        ctx.restore()
      }

      // balls
      for (const b of balls) drawBall(b, dk)
      for (const chain of snowmen()) dressSnowman(chain)

      // first-time hint at the right end of the pile
      if (!played && comp && comp.w > 260) {
        const a = 0.55 + 0.25 * Math.sin(now / 600)
        ctx.globalAlpha = a
        ctx.font = '500 12px Inter, system-ui, sans-serif'
        ctx.fillStyle = dk ? '#c8ccd3' : '#6b7280'
        ctx.textAlign = 'right'
        ctx.fillText(t('snow.hint'), comp.x + comp.w - 18, comp.y - PILE_MAX - 8)
        ctx.globalAlpha = 1
      }

      if (cheer) {
        const age = (now - cheer.t) / 1000
        if (age > 2.6) cheer = null
        else {
          const a = Math.min(1, age * 4, (2.6 - age) * 2)
          ctx.globalAlpha = a
          ctx.font = '600 13px Inter, system-ui, sans-serif'
          const text = t('snow.done')
          const w = ctx.measureText(text).width + 22
          const x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, cheer.x))
          const y = cheer.y - age * 10
          ctx.fillStyle = '#c6f432'
          roundRect(x - w / 2, y - 14, w, 28, 14)
          ctx.fill()
          ctx.fillStyle = '#0b0b0d'
          ctx.textAlign = 'center'
          ctx.fillText(text, x, y + 4.5)
          ctx.globalAlpha = 1
        }
      }
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath()
      ctx.moveTo(x + r, y)
      ctx.arcTo(x + w, y, x + w, y + h, r)
      ctx.arcTo(x + w, y + h, x, y + h, r)
      ctx.arcTo(x, y + h, x, y, r)
      ctx.arcTo(x, y, x + w, y, r)
      ctx.closePath()
    }

    function drawBall(b, dk) {
      // contact shadow
      if (!b.held && !b.vy && !(b.on && typeof b.on === 'object')) {
        ctx.fillStyle = dk ? 'rgba(0,0,0,0.35)' : 'rgba(60,80,110,0.14)'
        ctx.beginPath()
        ctx.ellipse(b.x, b.y + b.r * 0.92, b.r * 0.85, b.r * 0.16, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.65, '#f4f7fb')
      g.addColorStop(1, dk ? '#c9d3e0' : '#d5dfeb')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      ctx.fill()
      if (b.held) {
        ctx.strokeStyle = 'rgba(198,244,50,0.9)'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      // lumps that turn with the ball, so rolling reads as rolling
      if (b.r > 7) {
        ctx.fillStyle = 'rgba(160,178,200,0.45)'
        for (let k = 0; k < 4; k++) {
          const a = b.rot + k * 1.7
          const d = b.r * (0.35 + 0.12 * k)
          const x = b.x + Math.cos(a) * d
          const y = b.y + Math.sin(a) * d * 0.9
          ctx.beginPath()
          ctx.arc(x, y, Math.max(0.8, b.r * 0.06), 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }

    function dressSnowman(chain) {
      const top = chain[0]
      const mid = chain[1]
      const r = top.r
      // face
      ctx.fillStyle = '#1b1c1f'
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(top.x + s * r * 0.32, top.y - r * 0.18, Math.max(1.4, r * 0.1), 0, Math.PI * 2)
        ctx.fill()
      }
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath()
        ctx.arc(top.x + k * r * 0.17, top.y + r * 0.3 + (4 - k * k) * r * 0.035, Math.max(0.8, r * 0.05), 0, Math.PI * 2)
        ctx.fill()
      }
      // carrot
      ctx.fillStyle = '#f97316'
      ctx.beginPath()
      ctx.moveTo(top.x, top.y - r * 0.02)
      ctx.lineTo(top.x + r * 0.75, top.y + r * 0.1)
      ctx.lineTo(top.x, top.y + r * 0.2)
      ctx.closePath()
      ctx.fill()
      // a lime scarf where the head meets the body
      const sy = top.y + r * 0.82
      ctx.fillStyle = '#c6f432'
      roundRect(top.x - r * 0.85, sy - r * 0.12, r * 1.7, r * 0.26, r * 0.12)
      ctx.fill()
      ctx.fillRect(top.x + r * 0.35, sy, r * 0.24, r * 0.6)
      // buttons
      ctx.fillStyle = '#1b1c1f'
      for (let k = 0; k < 3; k++) {
        ctx.beginPath()
        ctx.arc(mid.x, mid.y - mid.r * 0.45 + k * mid.r * 0.38, Math.max(1.2, mid.r * 0.08), 0, Math.PI * 2)
        ctx.fill()
      }
      if (chain.length < 3) return
      // stick arms and a hat for the full snowman
      ctx.strokeStyle = '#7c4a21'
      ctx.lineWidth = Math.max(1.5, mid.r * 0.07)
      ctx.lineCap = 'round'
      for (const s of [-1, 1]) {
        const x0 = mid.x + s * mid.r * 0.85
        const y0 = mid.y - mid.r * 0.25
        const x1 = x0 + s * mid.r * 0.9
        const y1 = y0 - mid.r * 0.55
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.moveTo(x0 + (x1 - x0) * 0.6, y0 + (y1 - y0) * 0.6)
        ctx.lineTo(x0 + (x1 - x0) * 0.6 + s * mid.r * 0.15, y0 + (y1 - y0) * 0.6 - mid.r * 0.3)
        ctx.stroke()
      }
      ctx.fillStyle = '#16171a'
      const hy = top.y - r * 0.78
      ctx.fillRect(top.x - r * 0.85, hy - r * 0.1, r * 1.7, r * 0.18)
      ctx.fillRect(top.x - r * 0.55, hy - r * 0.95, r * 1.1, r * 0.9)
      ctx.fillStyle = '#c6f432'
      ctx.fillRect(top.x - r * 0.55, hy - r * 0.32, r * 1.1, r * 0.16)
    }

    // ───── loop ─────
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (!visible || document.hidden) {
        last = now
        return
      }
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (W !== Math.round(hero.clientWidth) || H !== Math.round(hero.clientHeight)) resize()
      step(dt, now)
      draw(now)
    }

    const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => (visible = en.isIntersecting)) : null
    io?.observe(hero)
    resize()
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      io?.disconnect()
      hero.classList.remove('snow-grab', 'snow-grabbing')
      hero.removeEventListener('pointerdown', onDown, true)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerup', onUp)
      hero.removeEventListener('pointercancel', onUp)
      hero.removeEventListener('dblclick', onDbl)
      hero.removeEventListener('touchstart', onTouch)
      hero.removeEventListener('touchmove', onTouchMove)
    }
  }, [snow, root])

  if (!snow) return null
  return <canvas ref={canvas} className="hx-snow" aria-hidden="true" />
}
