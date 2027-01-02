// The opening animation over the boot splash: the pen writes «qalam ai» (each letter appears in lime, then
// turns black or white), flies to its place beside the word and smiles; on a slow line it sways over a small
// moving bar. Drawn by code (~4 KB gzipped, inlined into index.html by scripts/vite-boot-loader.mjs), so it
// shows before anything else loads.
//   · on every load, and again when a page's code takes over 0.35 s to download (App.jsx's PageLoading calls
//     __qalamLoader.show); with reduced motion the finished picture stands still; only old browsers see the
//     plain .boot-splash underneath;
//   · runs in a worker (OffscreenCanvas) where there is one, so the app starting up cannot freeze it;
//   · never holds the page back: it fades out (0.25 s) as soon as the page is ready.
// White, or black when the app opens in dark mode (data-theme, set at the top of index.html). Plain script:
// no imports; `scene` must not touch the page (its source is also handed to the worker).
function scene(cv, G, o0) {
  var x = cv.getContext('2d')
  var W, H, D, S
  var t0 = performance.now()
  var live = true
  var shown = false
  var dark = o0.dark
  var P = Math.PI * 2
  var NIB = new Path2D('M30 12C80 2 140 0 170 6c16 4 20 16 19 34l3 110c0 50-32 130-64 190-4 8-12 8-16 0C80 280 30 220 12 160 2 120 0 70 4 40 7 22 16 15 30 12z')
  var EYES = new Path2D('M60 132v22M134 122v22')
  var SMILE = new Path2D('M40 152q20-24 40 0M114 142q20-24 40 0')
  var SLIT = new Path2D('M111 250l6 76')
  var END = 1.75 // the word is written and the pen is home
  var STEP = 0.15
  var ink = dark ? [255, 255, 255] : [17, 17, 17]
  var LIME = [198, 244, 50]
  var letters = G.map(function (g) { return new Path2D(g[0]) })
  // where the pen's tip is: [time, x, y, angle, scale], in a 460 × 160 box
  var keys = [[0, 126, 70, 18, 0.13]]
  G.forEach(function (g, i) {
    var t = 0.12 + i * STEP
    keys.push([t, 120 + g[1], 74, 24, 0.13], [t + STEP * 0.6, 118 + g[1] + g[2] * 0.75, 104, 14, 0.13])
  })
  keys.push([1.3, 446, 62, 26, 0.14], [END, 72, 126, 0, 0.3])
  var next = typeof requestAnimationFrame == 'function' ? requestAnimationFrame : function (f) { setTimeout(function () { f(performance.now()) }, 16) }

  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
  function size(w, h, d) {
    W = w; H = h; D = d
    cv.width = W * D
    cv.height = H * D
    S = Math.min(W * 0.72, 440) / 460
  }
  function pen(t) {
    for (var i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        var a = keys[i - 1], b = keys[i], k = (t - a[0]) / (b[0] - a[0])
        k = k * k * (3 - 2 * k)
        return a.map(function (v, j) { return v + (b[j] - v) * k })
      }
    }
    return keys[keys.length - 1]
  }
  function draw(t) {
    x.setTransform(D, 0, 0, D, 0, 0)
    x.globalAlpha = 1
    x.fillStyle = dark ? '#0e0f11' : '#fff'
    x.fillRect(0, 0, W, H)
    x.translate(W / 2 - 230 * S, H / 2 - 80 * S)
    x.scale(S, S)
    letters.forEach(function (l, i) {
      var k = cl((t - 0.12 - i * STEP) / 0.45)
      if (!k) return
      var c = cl((k - 0.45) / 0.55)
      x.save()
      x.translate(118, 104 + 7 * (1 - k) * (1 - k))
      x.globalAlpha = cl(k / 0.45)
      x.fillStyle = 'rgb(' + LIME.map(function (v, j) { return Math.round(v + (ink[j] - v) * c) }) + ')'
      x.fill(l)
      x.restore()
    })
    // a small bar, only when the wait is long
    var bar = cl((t - 2.6) / 0.3)
    if (bar) {
      x.save()
      x.globalAlpha = bar
      x.beginPath()
      x.rect(230, 150, 130, 3)
      x.clip()
      x.fillStyle = dark ? '#2f3135' : '#e6e7e9'
      x.fillRect(230, 150, 130, 3)
      var m = ((t - 2.6) % 1.3) / 1.3
      x.fillStyle = 'rgb(' + LIME + ')'
      x.fillRect(170 + 190 * m * m * (3 - 2 * m), 150, 55, 3)
      x.restore()
    }
    var p = pen(t)
    var sway = t > END ? (1 - Math.cos(((t - END) / 2.4) * P)) / 2 : 0
    x.translate(p[1], p[2])
    x.rotate((p[3] * P) / 360)
    x.scale(p[4], p[4])
    x.translate(0, -16 * sway)
    x.rotate(-0.052 * sway)
    x.translate(-109, -344)
    var g = x.createLinearGradient(0, 0, 60, 344)
    g.addColorStop(0, dark ? '#fff' : '#2c2d31')
    g.addColorStop(1, dark ? '#cfd1d8' : '#0b0b0d')
    x.fillStyle = g
    x.fill(NIB)
    x.lineCap = 'round'
    x.strokeStyle = dark ? '#111' : '#fff'
    var happy = cl((t - END + 0.15) / 0.2)
    x.globalAlpha = 1 - happy
    x.lineWidth = 17
    x.stroke(EYES)
    x.globalAlpha = happy
    x.lineWidth = 14
    x.stroke(SMILE)
    x.globalAlpha = 1
    x.fillStyle = x.strokeStyle = '#777a82'
    x.beginPath()
    x.arc(108, 230, 10, 0, P)
    x.fill()
    x.lineWidth = 6
    x.stroke(SLIT)
  }
  function loop(n) {
    if (!live) return
    draw(o0.still ? END + 0.05 : Math.max(0, (n - t0) / 1000))
    if (!shown) {
      shown = true
      o0.say('shown')
    }
    next(loop)
  }
  size(o0.w, o0.h, o0.d)
  next(loop)
  return { size: size, stop: function () { live = false } }
}

;(function () {
  // the letters of «qalam ai» as outlines: [path, x, width]
  var G = [["M13.4 20.5Q12.1 20.5 12.1 19.4Q12.1 18.4 13.7 18.2L16.2 18Q18.2 17.8 19.1 16.9Q20 16 20.5 13.8L27.6 -16.8Q27.8 -17.5 27.4 -17.6Q26.9 -17.7 26.6 -17.1Q23.2 -10.2 20.2 -6.3Q17.1 -2.4 14.4 -0.8Q11.6 0.9 9 0.9Q5.3 0.9 3.3 -2.2Q1.3 -5.3 1.3 -11.3Q1.3 -17 2.9 -22.8Q4.5 -28.5 7.3 -33.7Q10.1 -38.9 13.7 -42.9Q17.2 -46.9 21.1 -49.2Q25.1 -51.6 29 -51.6Q30.9 -51.6 32.6 -50.9Q34.3 -50.1 35.4 -48.5Q36 -47.6 36.6 -47.6Q37.2 -47.6 37.8 -48.5Q38.9 -50.1 39.6 -50.5Q40.3 -51 40.9 -51Q42.2 -51 41.9 -49.6L27.2 13.8Q26.7 16 27.2 16.8Q27.8 17.5 29.6 17.8L31.3 18.1Q33.1 18.4 33.1 19.3Q33.1 20.5 31.4 20.5ZM11.4 -4.2Q13.8 -4.2 16.7 -7.1Q19.6 -10 22.5 -14.6Q25.3 -19.2 27.7 -24.5Q30.1 -29.8 31.6 -34.7Q33 -39.6 33 -43Q33 -49.1 28.7 -49.1Q26.1 -49.1 23.2 -46.8Q20.3 -44.4 17.6 -40.4Q15 -36.4 12.9 -31.4Q10.7 -26.3 9.4 -20.9Q8.1 -15.4 8.1 -10.2Q8.1 -6.7 9.1 -5.5Q10 -4.2 11.4 -4.2Z", 0, 42.5], ["M51.4 0.9Q47.8 0.9 45.8 -2.2Q43.8 -5.3 43.8 -11.3Q43.8 -17 45.4 -22.8Q47 -28.5 49.8 -33.7Q52.6 -38.9 56.2 -42.9Q59.7 -46.9 63.6 -49.2Q67.6 -51.6 71.5 -51.6Q73.4 -51.6 75.1 -50.9Q76.8 -50.1 77.9 -48.5Q78.5 -47.6 79.1 -47.6Q79.7 -47.6 80.3 -48.5Q81.4 -50.1 82.1 -50.5Q82.8 -51 83.4 -51Q84.7 -51 84.4 -49.6L75.5 -11.3Q74 -4.8 77.5 -4.8Q79.8 -4.8 81.7 -7.9Q83.5 -11 85.4 -17.5Q85.7 -18.6 86.7 -18.6Q87.4 -18.6 87.6 -18Q87.8 -17.4 87.6 -16.6Q85.7 -7.2 82.5 -3.1Q79.3 0.9 74.8 0.9Q70.9 0.9 69.2 -2.4Q67.6 -5.7 68.9 -11.4L70.2 -16.9Q70.4 -17.6 70 -17.7Q69.5 -17.8 69.2 -17.2Q63.7 -7.1 59.5 -3.1Q55.2 0.9 51.4 0.9ZM53.9 -4.2Q56.3 -4.2 59.2 -7.1Q62.1 -10 65 -14.6Q67.8 -19.2 70.2 -24.5Q72.6 -29.8 74 -34.7Q75.5 -39.6 75.5 -43Q75.5 -49.1 71.2 -49.1Q68.6 -49.1 65.7 -46.8Q62.8 -44.4 60.1 -40.4Q57.5 -36.4 55.4 -31.4Q53.2 -26.3 51.9 -20.9Q50.6 -15.4 50.6 -10.2Q50.6 -6.7 51.5 -5.5Q52.3 -4.2 53.9 -4.2Z", 42.5, 47.4], ["M97.3 1Q94 1 92.6 -1.5Q91.2 -3.9 92.5 -9.5L105.2 -64Q105.7 -65.8 105.2 -66.5Q104.8 -67.2 103.4 -67.3L100.4 -67.6Q98.9 -67.7 99.1 -68.9Q99.3 -69.8 100.5 -70Q104.1 -70.6 106.9 -71.5Q109.7 -72.3 111.4 -73.7Q112.2 -74.3 112.9 -74.3Q114.1 -74.3 113.8 -72.8L99 -9.4Q98.5 -7.2 98.8 -6Q99.2 -4.7 100.7 -4.7Q102.5 -4.7 104.7 -7.3Q106.8 -10 109.5 -17.4Q109.9 -18.7 110.9 -18.7Q112.4 -18.7 111.7 -16.9Q109.6 -10.1 107.1 -6.2Q104.5 -2.2 102 -0.6Q99.5 1 97.3 1Z", 89.9, 24.0], ["M122.8 0.9Q119.2 0.9 117.2 -2.2Q115.2 -5.3 115.2 -11.3Q115.2 -17 116.8 -22.8Q118.4 -28.5 121.2 -33.7Q124 -38.9 127.5 -42.9Q131.1 -46.9 135.1 -49.2Q139 -51.6 142.9 -51.6Q144.8 -51.6 146.5 -50.9Q148.2 -50.1 149.3 -48.5Q149.9 -47.6 150.5 -47.6Q151.1 -47.6 151.7 -48.5Q152.8 -50.1 153.5 -50.5Q154.2 -51 154.8 -51Q156.1 -51 155.8 -49.6L146.9 -11.3Q145.4 -4.8 148.9 -4.8Q151.2 -4.8 153.1 -7.9Q154.9 -11 156.8 -17.5Q157.1 -18.6 158.1 -18.6Q158.8 -18.6 159 -18Q159.2 -17.4 159 -16.6Q157.1 -7.2 153.9 -3.1Q150.7 0.9 146.2 0.9Q142.3 0.9 140.7 -2.4Q139 -5.7 140.3 -11.4L141.6 -16.9Q141.8 -17.6 141.4 -17.7Q140.9 -17.8 140.6 -17.2Q135.1 -7.1 130.9 -3.1Q126.6 0.9 122.8 0.9ZM125.3 -4.2Q127.7 -4.2 130.6 -7.1Q133.5 -10 136.4 -14.6Q139.2 -19.2 141.6 -24.5Q144 -29.8 145.4 -34.7Q146.9 -39.6 146.9 -43Q146.9 -49.1 142.6 -49.1Q140 -49.1 137.1 -46.8Q134.2 -44.4 131.6 -40.4Q128.9 -36.4 126.8 -31.4Q124.6 -26.3 123.3 -20.9Q122 -15.4 122 -10.2Q122 -6.7 122.8 -5.5Q123.7 -4.2 125.3 -4.2Z", 113.9, 47.4], ["M220.4 0.9Q216.8 0.9 215 -2.1Q213.2 -5.1 214.8 -11.4L222.5 -40.4Q223.6 -44.3 222.9 -45.8Q222.1 -47.3 220.7 -47.3Q218.7 -47.3 216.1 -44.6Q213.5 -41.8 210.7 -37.1Q207.8 -32.4 205.1 -26.4Q202.4 -20.4 200.1 -13.9Q197.8 -7.4 196.3 -1.1Q196 0 194.9 0H191Q189.6 0 189.9 -1.3L199.1 -40.4Q200 -44.3 199.4 -45.8Q198.7 -47.3 197.3 -47.3Q195.4 -47.3 192.8 -44.6Q190.2 -41.8 187.4 -37.1Q184.6 -32.4 181.9 -26.4Q179.2 -20.4 176.9 -13.9Q174.6 -7.4 173.2 -1.1Q172.9 0 171.8 0H167.7Q166.3 0 166.6 -1.3L176.1 -41.2Q176.6 -43.4 176.2 -44.7Q175.9 -45.9 174.4 -45.9Q172.6 -45.9 170.5 -43.2Q168.3 -40.6 165.6 -33.2Q165.2 -31.9 164.2 -31.9Q162.7 -31.9 163.4 -33.7Q165.6 -40.6 168.1 -44.5Q170.5 -48.4 173 -50Q175.5 -51.6 177.6 -51.6Q180.9 -51.6 182.3 -49.2Q183.7 -46.7 182.4 -41.1L179.9 -30.3Q179.8 -29.6 180.2 -29.5Q180.6 -29.4 180.9 -30Q186.7 -42 191.4 -46.8Q196.1 -51.6 200 -51.6Q203.7 -51.6 205.2 -48.6Q206.8 -45.6 205.4 -39.4L203.3 -30.3Q203.2 -29.6 203.6 -29.5Q204 -29.4 204.3 -30Q208.1 -38.1 211.5 -42.9Q214.8 -47.6 217.8 -49.6Q220.8 -51.6 223.4 -51.6Q227.1 -51.6 228.8 -48.6Q230.5 -45.6 228.8 -39.4L221.2 -10.4Q220.5 -7.6 221.1 -6.2Q221.7 -4.8 223.3 -4.8Q225.3 -4.8 227.2 -7.5Q229.2 -10.1 231.3 -17.5Q231.6 -18.6 232.6 -18.6Q233.4 -18.6 233.6 -18Q233.7 -17.4 233.5 -16.6Q231.6 -9.8 229.4 -6Q227.2 -2.1 225 -0.6Q222.7 0.9 220.4 0.9Z", 161.3, 74.5], ["M261.1 0.8Q257 0.8 253.8 -0.6Q250.7 -2 248.9 -4.8Q247.1 -7.6 247.1 -11.8Q247.1 -15.3 248.3 -17.8Q249.6 -20.2 251.8 -21.7Q254 -23.3 256.8 -24.1Q259.7 -24.9 262.9 -25.1Q266.5 -25.4 268.8 -25.8Q271 -26.2 272 -26.9Q273 -27.6 273 -28.9V-29.1Q273 -30.5 272.3 -31.6Q271.7 -32.6 270.4 -33.1Q269.1 -33.7 267.2 -33.7Q265.4 -33.7 264 -33.1Q262.5 -32.6 261.6 -31.6Q260.7 -30.6 260.3 -29.3L248.3 -30.8Q249.1 -34.5 251.6 -37.3Q254.1 -40 258 -41.6Q262 -43.1 267.3 -43.1Q271.3 -43.1 274.8 -42.2Q278.2 -41.2 280.8 -39.4Q283.4 -37.6 284.8 -35Q286.3 -32.3 286.3 -28.9V0H273.8V-6H273.4Q272.3 -3.8 270.5 -2.3Q268.8 -0.8 266.4 -0Q264.1 0.8 261.1 0.8ZM265.1 -8Q267.4 -8 269.2 -9Q271 -9.9 272.1 -11.5Q273.1 -13.1 273.1 -15.2V-19.2Q272.6 -18.9 271.7 -18.7Q270.9 -18.4 269.8 -18.2Q268.8 -18 267.8 -17.8Q266.7 -17.6 265.8 -17.5Q263.8 -17.2 262.5 -16.6Q261.1 -15.9 260.4 -14.9Q259.7 -13.9 259.7 -12.4Q259.7 -11 260.4 -10Q261.1 -9.1 262.3 -8.6Q263.5 -8 265.1 -8Z", 244.8, 45.9], ["M295.1 0V-42.6H308.4V0ZM301.7 -47.6Q298.9 -47.6 296.9 -49.5Q294.8 -51.3 294.8 -54Q294.8 -56.6 296.9 -58.5Q298.9 -60.4 301.7 -60.4Q304.6 -60.4 306.6 -58.5Q308.6 -56.7 308.6 -54Q308.6 -51.3 306.6 -49.4Q304.6 -47.6 301.7 -47.6Z", 290.7, 22.1]]
  if (!window.Path2D || !Path2D.prototype.addPath) return // old browsers: the plain splash
  var on = null // the run on the screen
  window.__qalamLoader = {
    show: function () { if (!on) start() },
    remove: function () { if (on) on() },
  }
  start()
  function start() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark'
    var cv = document.createElement('canvas')
    cv.id = 'boot-loader'
    cv.setAttribute('aria-hidden', 'true')
    // under the watchdog's note and card (index.html), over everything else
    cv.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:2147483600;background:' + (dark ? '#0e0f11' : '#fff')
    document.body.appendChild(cv)
    var leaving = false, worker = null, here = null, poll
    function remove() {
      clearInterval(poll)
      removeEventListener('resize', resize)
      if (here) here.stop()
      if (worker) worker.terminate()
      if (cv.parentNode) cv.parentNode.removeChild(cv)
      here = worker = null
      if (on === remove) on = null
    }
    function say(m) {
      if (m !== 'shown') remove() // the worker could not draw
    }
    function view() {
      return { w: innerWidth, h: innerHeight, d: Math.min(window.devicePixelRatio || 1, 2) }
    }
    function resize() {
      var v = view()
      if (worker) worker.postMessage(v)
      else if (here) here.size(v.w, v.h, v.d)
    }
    function leave() {
      if (leaving) return
      leaving = true
      on = null // a new wait may start its own
      clearInterval(poll)
      cv.style.pointerEvents = 'none'
      cv.style.transition = 'opacity .25s'
      cv.style.opacity = 0
      setTimeout(remove, 270)
    }
    on = remove
    var o = view()
    o.dark = dark
    o.still = !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches
    try {
      if (cv.transferControlToOffscreen && window.Worker && window.Blob) {
        var code = 'var s;' + scene.toString() + ';onmessage=function(e){var m=e.data;if(m.cv){try{m.o.say=function(x){postMessage(x)};s=' + scene.name + '(m.cv,m.G,m.o)}catch(x){postMessage("fail")}}else s&&s.size(m.w,m.h,m.d)}'
        var url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
        worker = new Worker(url)
        worker.onmessage = function (e) { say(e.data) }
        worker.onerror = function (e) { if (e.preventDefault) e.preventDefault(); remove() }
        var off = cv.transferControlToOffscreen()
        worker.postMessage({ cv: off, G: G, o: o }, [off])
      } else {
        o.say = say
        here = scene(cv, G, o)
      }
    } catch (e) {
      return remove()
    }
    addEventListener('resize', resize)
    poll = setInterval(function () {
      if (window.__qalamBooted && !document.querySelector('#root .boot-splash')) leave()
    }, 50)
  }
})()
