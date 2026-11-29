// «Sehrli boğ» — the garden layout of the invitation page (shared/invite.js picks it when data.layout is
// 'garden'). A cream-and-gold wedding design drawn on a 320-unit column (--u = one design unit), so it looks
// the same on every phone and stands as a centred column on a computer: a sealed envelope that opens, a
// swan pond, a flip countdown, a timeline a rose slides down, falling petals around the venue, a framed map,
// flowers that sway and breathe, and a wax seal that opens the answer form.
//
// The texts here are print labels of the invitation (its own language), not interface text.

const A = '/invite/garden-'
const u = (n) => `calc(${n}*var(--u))`
/** left/top/width/height of a decoration, in design units. */
const box = (x, y, w, h) => `left:${u(x)};top:${u(y)};width:${u(w)}${h == null ? '' : `;height:${u(h)}`}`

/** Falling petals around the venue: where each starts and where it drifts to. */
const PETALS = [
  [1, 295, 20, 41, 41, 77, 381, 8],
  [2, 37, 11, 43, 45, -60, 360, 8],
  [3, -34, 127, 42, 42, 50, 230, 7],
  [4, 327, 144, 38, 31, -70, 260, 7],
  [5, -15, 260, 38, 50, 39, 83, 3],
  [6, 250, 284, 42, 39, -39, 73, 3],
]

const ARROW = '<svg viewBox="0 0 25 15.86" aria-hidden="true"><path d="M1 1C4.4 5.4 9.1 9.6 12.5 14C16.8 9.6 19.7 5.4 24 1" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round"/></svg>'
const CLOSE = '<svg viewBox="0 0 23 23" aria-hidden="true"><rect transform="rotate(-45 11.3 11.3)" x="10.3" y="-3.7" width="2" height="30"/><rect transform="rotate(45 11.3 11.3)" x="10.3" y="-3.7" width="2" height="30"/></svg>'

/** Uzbek letters of the new alphabet spelled the usual way, so a maps search finds the address. */
const mapQuery = (s) =>
  s
    .replace(/[öÖ]/g, (c) => (c === 'ö' ? 'oʻ' : 'Oʻ'))
    .replace(/[ğĞ]/g, (c) => (c === 'ğ' ? 'gʻ' : 'Gʻ'))
    .replace(/[şŞ]/g, (c) => (c === 'ş' ? 'sh' : 'Sh'))
    .replace(/[çÇ]/g, (c) => (c === 'ç' ? 'ch' : 'Ch'))
    .replace(/ñ/g, 'ng')
    .replace(/[«»"]/g, '')

/**
 * @param h helpers from shared/invite.js: esc, para, autoDateText, eventDays, autoCalendarNote, inviteTitle
 */
export function gardenParts(h) {
  const { esc, para } = h

  /** "J&M" on the seals. */
  const initials = (d) => {
    const l = [d.names.a, d.names.b].filter((x) => x.trim()).map((x) => esc([...x.trim()][0].toUpperCase()))
    return l.join(`<i>${esc(d.names.and.trim() || '&')}</i>`)
  }
  /** Names a little smaller when they are long, so two of them still fit the column. */
  const nameSize = (d) => {
    const n = Math.max(...[d.names.a, d.names.b].map((x) => [...x.trim()].length))
    return n > 11 ? 50 : n > 8 ? 62 : 80
  }
  const img = (src, style, cls = '', extra = '') => `<img class="g-abs ${cls}" src="${esc(src)}" alt="" style="${style}" draggable="false"${extra}>`
  const title = (t, cls = '') => (t.trim() ? `<h2 class="g-title ${cls}">${esc(t)}</h2>` : '')
  const lead = (t, cls = '') => (t.trim() ? `<p class="g-lead ga ga-up ${cls}">${para(t)}</p>` : '')

  function hero(s, d, L, ctx) {
    const date = s.dateText.trim() || h.autoDateText(d)
    const names = [d.names.a, d.names.b].filter((x) => x.trim())
    const size = nameSize(d)
    const two = names.length === 2
    const media = ctx.static
      ? `<img src="${A}swans.webp" alt="">`
      : `<video src="${A}swans.mp4" poster="${A}swans.webp" autoplay muted loop playsinline preload="auto"></video>`
    const lines = s.verse.split('\n').filter((x) => x.trim())
    const photo = s.photo ? `<div class="g-photo ga ga-zoom g-ph-${s.shape}"><img src="${esc(s.photo)}" alt="${esc(h.inviteTitle(d))}"></div>` : ''
    return `<section id="s-${s.id}" class="g-sec g-hero">
<div class="g-abs g-vid" style="${box(0, 0, 320, 492)}">${media}</div><div class="g-abs g-glow" style="${box(0, 0, 320, 676)}"></div>
${img(`${A}hero-ground.webp`, `left:${u(-212)};top:${u(763)};width:${u(744)};bottom:0`, 'g-fill')}
${s.top ? `<p class="g-abs g-event ga ga-up g-first${[...s.top].length > 18 ? ' g-long' : ''}" style="${box(-120, 154, 560)}">${esc(s.top)}</p>` : ''}
<p class="g-abs g-date ga ga-up g-first" style="${box(-120, 196, 560)}">${esc(date)}</p>
${names.length ? `<div class="g-abs g-names ga ga-up g-first" style="${box(-120, two ? 294 : 330, 560)};font-size:${u(size)}">${two ? `<span>${esc(names[0])}</span><span class="g-amp">${esc(d.names.and.trim() || '&')}</span><span>${esc(names[1])}</span>` : `<span>${esc(names[0])}</span>`}</div>` : ''}
<p class="g-abs g-scroll" style="${box(2, 518, 316)}">${esc(L.scroll)}</p><span class="g-abs g-arrow g-bob" style="${box(148, 558, 25, 16)}">${ARROW}</span>
${img(`${A}hero-left.webp`, box(-77, 568, 218, 334), 'g-sway-a')}${img(`${A}hero-right.webp`, box(198, 586, 210, 319), 'g-sway-b')}${img(`${A}hero-divider.webp`, box(19, 813, 283, 86))}
<div class="g-flow" style="padding-top:${u(899)}">
${lines.length ? `<p class="g-tag ga ga-in">${lines.map(esc).join('<br>')}</p>` : ''}${s.arabic ? `<p class="g-ar ga ga-in" dir="rtl" lang="ar">${esc(s.arabic)}</p>` : ''}${s.ref ? `<p class="g-ref ga ga-in">${esc(s.ref)}</p>` : ''}
${photo}${s.text || s.text2 ? `<p class="g-intro ga ga-in" style="--dl:.2s">${[s.text, s.text2].filter(Boolean).map(para).join('<br>')}</p>` : ''}${s.times ? `<p class="g-times ga ga-in">${esc(s.times)}</p>` : ''}
</div></section>`
  }

  function countdown(s, d, L) {
    const cells = L.units
      .map((x, k) => `${k ? `<span class="g-cd-sep" style="--i:${k}">:</span>` : ''}<div class="g-cd-b" style="--i:${k}"><div class="g-cd-w"><b class="gcd-n" data-u="${k}">00</b></div><small>${esc(x)}</small></div>`)
      .join('')
    return `<section id="s-${s.id}" class="g-sec g-cd">${title(s.title)}<div class="cd-grid gcd ga" data-done="${esc(s.done)}">${cells}</div></section>`
  }

  function program(s) {
    const rows = s.items
      .map((x, k) => `<div class="g-tl-row ga ga-in" style="--dl:${[0, 0.1, 0.1, 0.3, 0.4][k] ?? 0.4}s"><b>${esc(x.time)}</b><i class="g-dot"></i><span>${esc(x.title)}</span></div>`)
      .join('')
    return `<section id="s-${s.id}" class="g-sec g-prog">
${img(`${A}schedule-top.webp`, `left:${u(-212)};top:${u(-20)};width:${u(744)};height:62%`, 'g-fill')}${img(`${A}schedule-bottom.webp`, `left:${u(-212)};top:56%;bottom:${u(-10)};width:${u(744)}`, 'g-fill')}
<div class="g-head">${img(`${A}left-element.webp`, box(-34, 11, 79, 41), 'ga ga-left')}${title(s.title)}${img(`${A}right-element.webp`, box(277, 11, 78, 41), 'ga ga-right')}</div>
${s.items.length ? `<div class="g-tl"${s.items.length > 1 ? ' data-rose' : ''}><i class="g-tl-line"></i>${rows}<img class="g-rose" src="${A}rose.webp" alt=""></div>` : ''}</section>`
  }

  function location(s, d, L, ctx) {
    const where = [s.place, s.addr].filter((x) => x.trim()).join(', ')
    const petals = PETALS.map(([n, x, y, w, hh, dx, dy, dur]) => img(`${A}petal${n}.webp`, `${box(x, y, w, hh)};--dx:${u(dx)};--dy:${u(dy)};--dur:${dur}s`, 'ga ga-petal')).join('')
    const frame = !ctx.static && where
      ? `<div class="g-map ga ga-zoom">${img(`${A}map-top.webp`, `left:${u(72.5)};top:${u(-26)};width:${u(190)};height:${u(42)}`, 'g-map-o')}<iframe title="${esc(s.place || s.title)}" src="https://maps.google.com/maps?q=${encodeURIComponent(mapQuery(where))}&amp;z=15&amp;output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>${img(`${A}map-bottom.webp`, `left:${u(72.5)};bottom:${u(-26)};width:${u(190)};height:${u(42)}`, 'g-map-o')}</div>`
      : ''
    return `<section id="s-${s.id}" class="g-sec g-loc"><div class="g-loc-in">${petals}
${title(s.title)}<img class="g-div ga ga-zoom" src="${A}divider-small.webp" alt="">
${s.place ? `<p class="g-place ga ga-up">${esc(s.place)}</p>` : ''}${s.addr ? `<p class="g-addr ga ga-up">${esc(s.addr)}</p>` : ''}
${s.items.length ? `<div class="g-when ga ga-up">${s.items.map((x) => `<span><small>${esc(x.label)}</small><b>${esc(x.time)}</b></span>`).join('')}</div>` : ''}
${s.photo ? `<div class="g-venue ga ga-zoom"><img src="${esc(s.photo)}" alt="" loading="lazy"></div>` : ''}</div>
${frame}${s.map ? `<a class="g-btn ga ga-up" href="${esc(s.map)}" target="_blank" rel="noopener noreferrer">${esc(s.mapButton || 'Map')}</a>` : ''}</section>`
  }

  function calendar(s, d, L) {
    const days = h.eventDays(d)
    const first = days[0]
    const marked = new Set(days.filter((x) => x.m === first.m && x.y === first.y).map((x) => x.d))
    const lead0 = (new Date(Date.UTC(first.y, first.m, 1)).getUTCDay() + 6) % 7
    const count = new Date(Date.UTC(first.y, first.m + 1, 0)).getUTCDate()
    const cells = [...Array(lead0).fill(''), ...Array.from({ length: count }, (_, i) => i + 1)]
    return `<section id="s-${s.id}" class="g-sec g-cal g-band">${title(s.title)}${lead(s.text)}
<div class="g-cal-c ga ga-zoom"><p class="g-cal-m">${esc(L.months[first.m])} ${first.y}</p><div class="g-cal-g">${L.weekdays.map((w) => `<span class="wd">${esc(w)}</span>`).join('')}${cells
      .map((n) => `<span${n && marked.has(n) ? ' class="on"' : ''}>${n}</span>`)
      .join('')}</div><p class="g-cal-n">${esc(s.note.trim() || h.autoCalendarNote(d, L))}</p></div></section>`
  }

  /** Dress code, gift and any free text: paper on linen with breathing flowers. */
  function paper(s, inner, flip) {
    const fl = flip
      ? `${img(`${A}dress-left.webp`, `left:${u(-62)};top:${u(-14)};width:${u(160)};height:${u(153)}`, 'g-breathe g-mirror')}${img(`${A}dress-right.webp`, `right:${u(-78)};bottom:${u(-70)};width:${u(170)};height:${u(224)}`, 'g-breathe g-mirror')}`
      : `${img(`${A}dress-right.webp`, `right:${u(-96)};top:${u(-1)};width:${u(230)};height:${u(302)}`, 'g-breathe')}${img(`${A}dress-left.webp`, `left:${u(-80)};bottom:${u(-14)};width:${u(210)};height:${u(201)}`, 'g-breathe')}`
    return `<section id="s-${s.id}" class="g-sec g-paper g-band">${img(`${A}hero-ground.webp`, `left:${u(-212)};top:${u(14)};width:${u(744)};bottom:${u(14)}`, 'g-fill')}${fl}<div class="g-paper-in">${inner}</div></section>`
  }

  function gift(s, d, L, ctx) {
    return paper(
      s,
      `${title(s.title)}${lead(s.text)}${s.card ? `<div class="g-card ga ga-up"><b>${esc(s.card)}</b><button type="button" class="copy" data-copy="${esc(s.card.replace(/\s+/g, ''))}" aria-label="${esc(L.copy)}">${h.COPY}</button></div>` : ''}${s.holder ? `<p class="g-holder">${esc(s.holder)}</p>` : ''}<p class="hint" data-copied="${esc(L.copied)}"></p>`,
      ctx.n % 2 === 1,
    )
  }

  function text(s, d, L, ctx) {
    return paper(s, `${title(s.title)}${lead(s.text)}${h.textExtras ? h.textExtras(s) : ''}`, ctx.n % 2 === 1)
  }

  function gallery(s) {
    return `<section id="s-${s.id}" class="g-sec g-gal">${title(s.title)}<div class="g-gal-g">${s.photos.map((p, k) => `<button type="button" class="gal-i ga ga-zoom" style="--dl:${(k % 4) * 0.08}s" data-src="${esc(p)}"><img src="${esc(p)}" alt="" loading="lazy"></button>`).join('')}</div></section>`
  }

  function rsvp(s, d, L, ctx) {
    const mid = `gm-${s.id}`
    const form = `<form class="rs g-form" novalidate>
<label class="g-f"><span>${esc(L.name)}</span><input name="name" maxlength="80" autocomplete="name"></label>
<div class="g-f g-radios" role="radiogroup"><label><input type="radio" name="answer" value="yes" checked><i></i><span>${esc(s.yes)}</span></label><label><input type="radio" name="answer" value="no"><i></i><span>${esc(s.no)}</span></label></div>
${s.guests ? `<label class="g-f"><span>${esc(L.guests)}</span><select name="guests">${Array.from({ length: 10 }, (_, k) => `<option value="${k + 1}">${k + 1}${k === 9 ? '+' : ''}</option>`).join('')}</select></label>` : ''}
<label class="g-f"><span>${esc(L.note)}</span><textarea name="note" rows="2" maxlength="300"></textarea></label>
<button type="submit" class="g-submit"><span>${esc(s.button)}</span><i aria-hidden="true"></i></button><p class="rs-msg" role="status"></p></form><p class="rs-done" hidden>${esc(s.thanks)}</p>`
    return `<section id="s-${s.id}" class="g-sec g-rsvp g-band">${title(s.title)}${lead(s.text)}
<button type="button" class="g-seal ga ga-zoom" style="--dl:.4s" data-gopen="${mid}" aria-label="${esc(s.title || s.button)}"><img src="${A}seal.webp" alt="" draggable="false"><span>${initials(d)}</span></button>
<span class="g-arrow g-bob g-arrow-c">${ARROW}</span><button type="button" class="g-cta" data-gopen="${mid}">${esc(L.reply)}</button></section>
${ctx.static ? '' : `<div class="g-modal" id="${mid}" hidden><button type="button" class="g-x" data-gclose aria-label="${esc(L.close)}">${CLOSE}</button><div class="g-sheet" role="dialog" aria-modal="true" aria-label="${esc(s.title)}">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}${s.text ? `<p class="g-sheet-t">${para(s.text)}</p>` : ''}${form}</div></div>`}`
  }

  function footer(s, d) {
    const names = [d.names.a, d.names.b].filter((x) => x.trim())
    const sign = names.length ? names.map(esc).join(` ${esc(d.names.and.trim() || '&')} `) : ''
    const head = s.title.trim() || s.text.trim()
    const body = s.title.trim() ? s.text : ''
    return `<section id="s-${s.id}" class="g-sec g-foot${s.photo ? ' has-ph' : ''}">${s.photo ? `${img(s.photo, `left:0;top:0;width:100%;height:${u(675)}`, 'g-cover')}<div class="g-abs g-fade" style="${box(0, 0, 320, 237)}"></div>` : ''}
<div class="g-foot-in">${head ? `<h2 class="g-title ga ga-in">${para(head)}</h2>` : ''}${body ? `<p class="g-lead ga ga-up">${para(body)}</p>` : ''}${sign ? `<p class="g-sign ga ga-up">${sign}</p>` : ''}</div>
${img(`${A}footer-flowers.webp`, `left:${u(-108)};bottom:${u(-37)};width:${u(537)};height:${u(537)}`, 'g-breathe-sm')}</section>`
  }

  const SECTIONS = { hero, countdown, program, location, calendar, gift, gallery, rsvp, footer, text }

  /** One section of the page. ctx.n counts the paper sections so their flowers alternate sides. */
  function section(s, d, L, ctx) {
    const fn = SECTIONS[s.type] ?? text
    if (s.type === 'gift' || s.type === 'text') ctx.n = (ctx.n ?? -1) + 1
    return fn(s, d, L, ctx)
  }

  /** The sealed envelope shown before the invitation; opens in two halves. */
  function cover(d, L, shown) {
    return `<div class="cover g-env${shown ? '' : ' gone'}" role="button" tabindex="0" aria-label="${esc(d.cover.button || L.reply)}">
<div class="g-env-box"><div class="g-env-h l"><img src="${A}envelope.webp" alt=""></div><div class="g-env-h r"><img src="${A}envelope.webp" alt=""></div><div class="g-env-seal"><span>${initials(d)}</span></div>${d.cover.subtitle || d.cover.top ? `<p class="g-env-sub">${esc(d.cover.subtitle || d.cover.top)}</p>` : ''}</div>
<div class="g-env-tap"><span class="g-chev"></span><span>${esc(d.cover.button || L.open)}</span></div></div>`
  }

  return { section, cover }
}

/** The garden stylesheet. Colours come from the theme: bg cream · band linen · ink brown · text gold · soft taupe · accent wine · page sand. */
export function gardenCss(d, f, rgba) {
  const t = d.theme
  const q = (n) => `'${n}'`
  return `:root{--bg:${t.bg};--band:${t.band};--ink:${t.ink};--text:${t.text};--soft:${t.soft};--accent:${t.accent};--page:${t.page};
--u:calc(min(100vw,464px)/320);--fn:${q(f.names)},'Marck Script',cursive;--fh:${q(f.head)},'Marck Script',cursive;--fb:${q(f.body)},Georgia,serif;--fo:'Ovo','Cormorant Garamond',Georgia,serif;--fc:'Cinzel','Cormorant Garamond',Georgia,serif;
--k:${f.scale};--a10:${rgba(t.accent, 0.1)};--t40:${rgba(t.text, 0.4)};--i20:${rgba(t.ink, 0.2)};--i60:${rgba(t.ink, 0.6)};--bg0:${rgba(t.bg, 0)}}
*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent}html.locked,html.locked body{overflow:hidden;height:100%}
body{margin:0;min-height:100vh;background:var(--page);font-family:var(--fb);color:var(--ink);-webkit-font-smoothing:antialiased;overflow-x:hidden}
img,video{display:block;max-width:none}button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.qi{position:relative;width:min(100vw,464px);min-height:100vh;margin:0 auto;background:var(--bg);overflow:hidden;box-shadow:0 25px 60px rgba(0,0,0,.18)}
.g-sec{position:relative;overflow:hidden;background:var(--bg);text-align:center}.g-band{background:var(--band)}
.g-abs{position:absolute;margin:0;pointer-events:none;user-select:none}img.g-abs{object-fit:contain}.g-fill{object-fit:fill!important}.g-cover{object-fit:cover!important}
.g-title{position:relative;z-index:5;margin:0;font-family:var(--fh);font-weight:400;font-size:${u(41)};line-height:1.55;color:var(--text)}
.g-lead{position:relative;z-index:5;max-width:${u(300)};margin:${u(14)} auto 0;font-family:var(--fb);font-weight:500;font-size:calc(${u(21)}*var(--k));line-height:1.25;color:var(--ink)}
/* hero */
.g-hero{min-height:${u(1240)};padding-bottom:${u(70)}}
.g-vid{overflow:hidden}.g-vid video,.g-vid img{width:100%;height:100%;object-fit:cover}
.g-glow{opacity:.5;background:radial-gradient(circle at center,#fff9eb 0%,rgba(255,231,192,0) 85%)}
.g-event{z-index:5;font-family:var(--fh);font-size:${u(40)};line-height:.95;color:var(--text)}.g-event.g-long{top:${u(146)}!important;font-size:${u(28)};padding:0 ${u(130)}}
.g-date{z-index:5;font-family:var(--fo);font-size:${u(25)};line-height:1;letter-spacing:.02em;color:var(--text)}
.g-names{z-index:5;display:flex;flex-direction:column;align-items:center;font-family:var(--fn);line-height:.9;color:var(--text)}
.g-names .g-amp{margin:${u(2)} 0;font-family:var(--fh);font-size:.5em;line-height:1.1;color:var(--text);opacity:.92}
.g-scroll{z-index:5;font-family:var(--fh);font-size:${u(32)};line-height:1.1;color:var(--text)}
.g-arrow{z-index:5;display:block;color:#937100}.g-arrow svg{display:block;width:100%;height:100%}
.g-arrow-c{position:relative;width:${u(25)};height:${u(16)};margin:${u(14)} auto 0}
.g-flow{position:relative;z-index:5;padding-left:${u(12)};padding-right:${u(12)}}
.g-tag{margin:0;font-family:var(--fh);font-size:${u(37)};line-height:1.05;color:var(--text)}
.g-ar{margin:${u(16)} 0 0;font-family:var(--fb);font-size:${u(25)};color:var(--text)}.g-ref{margin:${u(4)} 0 0;font-size:${u(14)};color:var(--soft)}
.g-intro{max-width:${u(307)};margin:${u(42)} auto 0;font-family:var(--fb);font-weight:500;font-size:calc(${u(21)}*var(--k));line-height:1.25;color:var(--ink)}
.g-times{margin:${u(18)} 0 0;font-family:var(--fc);font-size:${u(12)};letter-spacing:.28em;text-transform:uppercase;color:var(--soft)}
.g-photo{width:${u(236)};margin:${u(30)} auto 0;padding:${u(6)};border:1px solid var(--t40);background:var(--bg)}.g-photo img{width:100%;height:${u(300)};object-fit:cover;object-position:top}
.g-ph-arch,.g-ph-arch img{border-radius:${u(120)} ${u(120)} ${u(6)} ${u(6)}}.g-ph-circle{border-radius:50%}.g-ph-circle img{height:${u(222)};border-radius:50%}.g-ph-rect,.g-ph-rect img{border-radius:${u(14)}}
/* countdown */
.g-cd{padding:${u(44)} 0 ${u(56)}}
.gcd{display:flex;justify-content:center;align-items:flex-start;gap:${u(6)};margin-top:${u(22)}}
.g-cd-b{min-width:${u(56)}}.g-cd-w{height:${u(56)};overflow:hidden;display:flex;align-items:center;justify-content:center}
.gcd-n{display:block;font-family:var(--fo);font-weight:400;font-size:${u(45)};line-height:1.2;white-space:nowrap;
background:linear-gradient(105deg,#b48c3d 0%,#b48c3d 25%,#cda95a 46%,#d8ba72 52%,#cda95a 58%,#b48c3d 75%,#b48c3d 100%);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
clip-path:inset(0 100% 0 0);transition:transform .55s cubic-bezier(.25,.1,.25,1),opacity .55s ease}
.gcd-n.fo{transform:translateY(-60%);opacity:0}.gcd-n.fi{transform:translateY(60%);opacity:0;transition:none}
.gcd.in .gcd-n{animation:ink 1.1s cubic-bezier(.4,0,.2,1) forwards,shimmer 4.5s ease-in-out infinite;animation-delay:calc(var(--i)*.18s),calc(1.1s + var(--i)*.18s)}
.g-cd-b{--i:0}.g-cd-b small{display:block;margin-top:${u(8)};font-family:var(--fo);font-size:${u(17)};color:#b48c3d;opacity:0;transition:opacity .8s ease}
.gcd.in .g-cd-b small{opacity:.85;transition-delay:calc(.9s + var(--i)*.18s)}
.g-cd-sep{margin-top:${u(2)};font-family:var(--fo);font-size:${u(44)};line-height:1;color:#b48c3d;opacity:0;transition:opacity .6s ease}.gcd.in .g-cd-sep{opacity:.9;transition-delay:calc(.07s + var(--i)*.18s)}
.g-cd .cd-done{margin:${u(16)} 0 0;font-family:var(--fh);font-size:${u(44)};color:var(--text)}
@keyframes ink{to{clip-path:inset(0 0 0 0)}}@keyframes shimmer{0%,100%{background-position:100% 0}50%{background-position:0 0}}
/* program */
.g-prog{padding:${u(45)} 0 ${u(80)}}.g-head{position:relative}
.g-tl{position:relative;z-index:3;margin-top:${u(44)}}
.g-tl-line{position:absolute;left:calc(50% - .5px);top:${u(39)};bottom:${u(39)};width:1px;background:var(--soft);opacity:.7}
.g-tl-row{position:relative;display:grid;grid-template-columns:1fr ${u(8)} 1fr;align-items:center;min-height:${u(78)}}
.g-tl-row b{padding-right:${u(30)};font-family:var(--fo);font-weight:400;font-size:${u(30)};line-height:1.1;letter-spacing:-.5px;color:var(--soft)}
.g-tl-row span{padding:0 ${u(16)} 0 ${u(30)};font-family:var(--fb);font-weight:500;font-size:calc(${u(20)}*var(--k));line-height:1.1;color:var(--ink)}
.g-dot{display:block;width:${u(8)};height:${u(8)};border-radius:50%;background:var(--soft)}
.g-rose{position:absolute;z-index:6;left:calc(50% - ${u(27.5)});top:${u(14)};width:${u(55)};height:${u(50)};object-fit:contain;will-change:transform}
/* location */
.g-loc{padding:${u(58)} 0 ${u(40)};overflow:visible;overflow-x:clip}.g-loc-in{position:relative;padding-bottom:${u(14)}}
.g-div{position:relative;width:${u(96)};height:${u(30)};margin:${u(-2)} auto 0;object-fit:contain}
.g-place{position:relative;z-index:5;max-width:${u(250)};margin:${u(4)} auto 0;font-family:var(--fb);font-weight:500;font-size:${u(20)};line-height:1.4;color:var(--ink)}
.g-addr{position:relative;z-index:5;max-width:${u(308)};margin:${u(4)} auto 0;font-family:var(--fb);font-weight:500;font-size:${u(17)};line-height:1.25;color:var(--ink)}
.g-when{position:relative;z-index:5;display:flex;flex-wrap:wrap;justify-content:center;gap:${u(6)} ${u(22)};margin-top:${u(14)}}
.g-when span{display:flex;flex-direction:column;align-items:center}.g-when small{font-family:var(--fc);font-size:${u(10)};letter-spacing:.2em;text-transform:uppercase;color:var(--soft)}.g-when b{font-family:var(--fo);font-weight:400;font-size:${u(26)};color:var(--text)}
.g-venue{position:relative;z-index:3;width:${u(380)};margin:${u(4)} ${u(-30)} 0}.g-venue img{width:100%;height:${u(253)};object-fit:contain}
.ga-petal{z-index:6}
.g-map{position:relative;width:${u(335)};height:${u(335)};margin:${u(58)} auto ${u(34)};padding:${u(3)};border-radius:${u(17)};background:linear-gradient(135deg,#b36e26,#edc785)}
.g-map iframe{display:block;width:100%;height:100%;border:0;border-radius:${u(15)};background:var(--band)}.g-map-o{z-index:3}
.g-btn{position:relative;z-index:5;display:inline-block;margin-top:${u(6)};padding:${u(11)} ${u(26)};border:1px solid #b48c3d;border-radius:999px;font-family:var(--fc);font-size:${u(12)};letter-spacing:.18em;text-transform:uppercase;text-decoration:none;color:var(--text);background:var(--bg)}
/* calendar */
.g-cal{padding:${u(50)} ${u(18)} ${u(56)}}
.g-cal-c{position:relative;z-index:4;max-width:${u(292)};margin:${u(24)} auto 0;padding:${u(18)} ${u(14)};border:1px solid var(--t40);border-radius:${u(18)};background:var(--bg)}
.g-cal-m{margin:0;font-family:var(--fo);font-size:${u(24)};color:var(--text)}.g-cal-g{display:grid;grid-template-columns:repeat(7,1fr);gap:${u(3)};margin-top:${u(12)}}
.g-cal-g span{display:flex;align-items:center;justify-content:center;height:${u(34)};border-radius:50%;font-family:var(--fo);font-size:${u(16)};color:var(--ink)}
.g-cal-g .wd{height:auto;font-family:var(--fc);font-size:${u(9.5)};letter-spacing:.06em;color:var(--soft)}
.g-cal-g .on{background:var(--accent);color:var(--bg);box-shadow:0 ${u(6)} ${u(14)} var(--a10)}.g-cal-n{margin:${u(12)} 0 0;font-family:var(--fb);font-weight:500;font-size:${u(17)};color:var(--ink)}
/* paper (dress code, gift, text) */
.g-paper{min-height:${u(300)};padding:${u(62)} 0 ${u(72)}}.g-paper-in{position:relative;z-index:5;padding:0 ${u(10)}}
.g-mirror{transform:scaleX(-1)}
.g-card{display:inline-flex;align-items:center;gap:${u(10)};margin-top:${u(18)};padding:${u(10)} ${u(12)} ${u(10)} ${u(18)};border:1px solid #c8a45c;border-radius:${u(14)};background:var(--bg)}
.g-card b{font-family:var(--fo);font-weight:400;font-size:${u(20)};letter-spacing:.04em;white-space:nowrap;color:var(--text)}
.copy{display:grid;place-items:center;width:${u(32)};height:${u(32)};border:1px solid #c8a45c;border-radius:${u(9)};color:var(--text)}.copy svg{width:${u(15)};height:${u(15)}}
.g-holder{margin:${u(10)} 0 0;font-family:var(--fc);font-size:${u(12)};letter-spacing:.16em;text-transform:uppercase;color:var(--soft)}.hint{min-height:${u(16)};margin:${u(6)} 0 0;font-size:${u(14)};color:var(--soft)}
/* colours, looks, contact of a text section */
.x-sw{display:flex;flex-wrap:wrap;justify-content:center;gap:${u(10)};margin-top:${u(18)}}.x-sw i{width:${u(42)};height:${u(42)};border-radius:50%;border:1px solid #c8a45c}
.x-looks{display:grid;grid-template-columns:1fr 1fr;gap:${u(12)};max-width:${u(280)};margin:${u(18)} auto 0}.x-looks img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:${u(8)}}.x-looks p{margin:${u(6)} 0 0;font-size:${u(14)};line-height:1.3;color:var(--ink)}
.x-ct{margin:${u(16)} 0 0;font-size:${u(18)};line-height:1.5;color:var(--ink)}.x-ct a{font-family:var(--fo);font-size:${u(21)};color:var(--text);text-decoration:none}
/* gallery */
.g-gal{padding:${u(48)} ${u(16)} ${u(52)}}.g-gal-g{display:grid;grid-template-columns:1fr 1fr;gap:${u(8)};margin-top:${u(20)}}
.gal-i{padding:${u(3)};border:1px solid var(--t40);border-radius:${u(10)};overflow:hidden;cursor:zoom-in;background:var(--bg)}.gal-i img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:${u(7)}}
.gal-i:first-child:nth-last-child(odd){grid-column:1/-1}.gal-i:first-child:nth-last-child(odd) img{aspect-ratio:4/3}
.lb{position:fixed;inset:0;z-index:2100;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.88);cursor:zoom-out}.lb img{max-width:100%;max-height:90vh;border-radius:8px}
/* rsvp */
.g-rsvp{padding:${u(51)} 0 ${u(40)}}
.g-seal{position:relative;z-index:5;display:block;width:${u(190)};height:${u(142)};margin:${u(16)} auto 0;transition:transform .3s ease}.g-seal:hover{transform:scale(1.04)}
.g-seal img{width:100%;height:100%;object-fit:contain}
.g-seal span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding-top:${u(4)};font-family:var(--fn);font-size:${u(40)};line-height:1;color:#e3c27e;text-shadow:0 1px 0 rgba(0,0,0,.35)}.g-seal i,.g-env-seal i{font-family:var(--fh);font-size:.6em;font-style:normal;margin:0 .06em}
.g-cta{position:relative;z-index:5;display:block;margin:${u(2)} auto 0;font-family:var(--fh);font-size:${u(32)};line-height:1.55;color:var(--text)}
.g-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:flex-start;justify-content:center;padding:60px 16px;overflow-y:auto;background:rgba(0,0,0,.8);animation:fade .3s ease both}.g-modal[hidden]{display:none}
.g-x{position:fixed;top:18px;right:18px;z-index:1;width:23px;height:23px;fill:#fff}.g-x svg{width:23px;height:23px}
.g-sheet{width:100%;max-width:480px;margin:auto 0;padding:34px 24px 28px;border-radius:6px;background:#fffaf8;text-align:left;animation:up .4s cubic-bezier(.22,.61,.36,1) both}
.g-sheet h3{margin:0;font-family:var(--fh);font-weight:400;font-size:40px;line-height:1.2;text-align:center;color:var(--text)}.g-sheet-t{margin:8px 0 24px;font-size:17px;line-height:1.35;text-align:center;color:var(--soft)}
.g-form{display:flex;flex-direction:column;gap:16px;font-family:var(--fb)}.rs[hidden],.rs-done[hidden]{display:none!important}
.g-f{display:block;margin:0}.g-f>span{display:block;margin-bottom:6px;font-size:17px;font-weight:600;color:#2a211b}
.g-f input,.g-f select,.g-f textarea{width:100%;min-height:52px;padding:12px 16px;border:1px solid #c9c9c9;border-radius:5px;background:#fff;font:500 17px var(--fb);color:#4f4f4f;outline:none;transition:border-color .2s}
.g-f textarea{min-height:76px;resize:vertical}.g-f input:focus,.g-f select:focus,.g-f textarea:focus{border-color:#b48c3d}
.g-radios label{display:flex;align-items:center;gap:10px;margin:6px 0;font-size:17px;color:#111;cursor:pointer}.g-radios input{position:absolute;opacity:0;pointer-events:none}
.g-radios i{flex:none;display:grid;place-items:center;width:20px;height:20px;border:2px solid #000;border-radius:50%;opacity:.6;transition:opacity .2s}
.g-radios i::after{content:'';width:10px;height:10px;border-radius:50%;background:#000;transform:scale(0);transition:transform .2s}
.g-radios input:checked+i{opacity:1}.g-radios input:checked+i::after{transform:scale(1)}.g-radios input:focus-visible+i{outline:2px solid #b48c3d;outline-offset:2px}
.g-submit{position:relative;overflow:hidden;height:54px;margin-top:4px;border-radius:20px;background:var(--accent);color:#f6f1e8;font:500 19px var(--fb);transition:opacity .2s}.g-submit:disabled{opacity:.7;cursor:default}
.g-submit i{position:absolute;top:0;left:-85px;width:50px;height:100%;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.35),rgba(255,255,255,0));transform:skewX(-25deg);animation:flash 3s linear infinite}
.rs-msg{min-height:18px;margin:0;font-size:15px;text-align:center;color:#b0413e}
.rs-done{margin:8px 0 0;padding:22px 12px;font-size:20px;text-align:center;color:var(--ink)}
/* footer */
.g-foot{min-height:${u(470)};padding:${u(12)} 0 ${u(340)};background:var(--page)}.g-foot.has-ph{height:${u(673)};min-height:0;padding-bottom:0}
.g-fade{background:linear-gradient(to bottom,var(--bg) 0%,var(--bg0) 100%)}.g-foot-in{position:relative;z-index:5;padding:0 ${u(12)}}
.g-sign{position:relative;z-index:5;margin:${u(14)} 0 0;font-family:var(--fb);font-weight:500;font-size:calc(${u(21)}*var(--k));color:var(--ink)}
.made{display:block;padding:16px 0 24px;background:var(--page);font-family:system-ui,sans-serif;font-size:11px;letter-spacing:.08em;text-align:center;color:var(--ink);opacity:.6;text-decoration:none}
/* envelope */
.cover.g-env{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--bg);cursor:pointer;user-select:none;transition:opacity 1s ease,visibility 1s}
.cover.g-env.gone{opacity:0;visibility:hidden;pointer-events:none}
.g-env::before{content:'';position:absolute;left:50%;top:50%;width:10px;height:70%;transform:translate(-50%,-50%);background:radial-gradient(closest-side,#fff7e2,rgba(255,236,190,0));opacity:0;transition:opacity .8s ease,width 1.4s cubic-bezier(.6,0,.2,1)}
.g-env-box{position:relative;width:min(100vw,440px,calc(100vh*941/1672));aspect-ratio:941/1672}
.g-env-h{position:absolute;inset:0;transition:transform 1.5s cubic-bezier(.65,0,.25,1) .55s,opacity 1.2s ease .8s}
.g-env-h img{width:100%;height:100%;object-fit:cover}.g-env-h.l{clip-path:inset(0 50% 0 0)}.g-env-h.r{clip-path:inset(0 0 0 50%)}
.g-env-seal{position:absolute;left:38.15%;top:42.75%;width:23.7%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;border-radius:50%;transition:transform 1s cubic-bezier(.5,0,.3,1) .35s,opacity .7s ease .55s,box-shadow .5s ease}
.g-env-seal span{font-family:var(--fn);font-size:min(calc(min(100vw,440px,calc(100vh*941/1672))*.105),48px);line-height:1;color:#d9b46a;text-shadow:0 1px 0 rgba(0,0,0,.4),0 0 1px rgba(255,220,150,.4);transform:translateY(4%)}
.g-env-sub{position:absolute;top:5.5%;left:14%;right:14%;margin:0;text-align:center;font-family:var(--fc);font-size:11px;line-height:1.5;letter-spacing:.24em;text-transform:uppercase;color:rgba(140,100,60,.85);transition:opacity .5s}.g-env.opening .g-env-sub{opacity:0}
.g-env-tap{position:absolute;bottom:30%;left:50%;display:flex;flex-direction:column;align-items:center;gap:7px;transform:translateX(-50%);animation:tapin 1.2s .8s both}
.g-env-tap span:last-child{font-family:var(--fc);font-size:11px;letter-spacing:.26em;text-transform:uppercase;white-space:nowrap;color:rgba(140,100,60,.85);animation:tappulse 2.4s 1.6s ease-in-out infinite}
.g-chev{width:10px;height:10px;border-right:1.5px solid rgba(140,100,60,.6);border-top:1.5px solid rgba(140,100,60,.6);transform:rotate(-45deg);animation:chev 2.4s 1.9s ease-in-out infinite}
.g-env.opening{cursor:default}.g-env.opening::before{opacity:1;width:120%}
.g-env.opening .g-env-seal{animation:sealglow .7s ease;transform:translateY(-38%) scale(.55);opacity:0}
.g-env.opening .g-env-h.l{transform:translateX(-62%) rotate(-4deg);opacity:0}.g-env.opening .g-env-h.r{transform:translateX(62%) rotate(4deg);opacity:0}
.g-env.opening .g-env-tap{opacity:0;transition:opacity .3s}
@keyframes sealglow{50%{box-shadow:0 0 26px 10px rgba(255,190,110,.75)}}
@keyframes tapin{from{opacity:0;transform:translateX(-50%) translateY(6px)}to{opacity:1;transform:translateX(-50%)}}
@keyframes tappulse{0%,100%{opacity:.5;letter-spacing:.26em}50%{opacity:1;letter-spacing:.3em}}
@keyframes chev{0%,100%{transform:rotate(-45deg);opacity:.6}50%{transform:rotate(-45deg) translate(2px,-2px);opacity:1}}
/* music */
.mute{position:fixed;right:max(16px,calc(50vw - min(50vw,232px) + 16px));bottom:calc(18px + env(safe-area-inset-bottom));z-index:900;display:grid;place-items:center;width:56px;height:56px;padding:0;border:0;border-radius:50%;background:var(--accent);color:#fff;box-shadow:0 6px 16px rgba(0,0,0,.22);transition:transform .2s}
.mute:active{transform:scale(.94)}.mute svg{width:24px;height:24px}.mute[hidden]{display:none}
/* entrance animations: shown once on screen (class .in) */
.js .ga{opacity:0;transition:opacity var(--dur,1.6s) ease var(--dl,0s),transform var(--dur,1.6s) cubic-bezier(.22,.61,.36,1) var(--dl,0s)}
.js .ga-up{transform:translateY(${u(30)})}.js .ga-left{transform:translateX(${u(-40)})}.js .ga-right{transform:translateX(${u(40)})}.js .ga-zoom{transform:scale(.9)}
.js .ga.in{opacity:1;transform:none}.js .g-first{--dl:.5s;--dur:2s}
.js .ga-petal{opacity:1;transition:none}.js .ga-petal.in{animation:petal var(--dur) ease-in forwards}
.js .gcd{opacity:1;transition:none}
@keyframes petal{0%{transform:none;opacity:1}45%{transform:translate(calc(var(--dx)*.4),calc(var(--dy)*.45)) rotate(-6deg);opacity:1}85%{transform:translate(calc(var(--dx)*.8),calc(var(--dy)*.9)) rotate(-7deg);opacity:.8}100%{transform:translate(var(--dx),var(--dy)) rotate(2deg);opacity:0}}
/* always moving */
.g-sway-a{animation:swaya 4s ease-in-out infinite}.g-sway-b{animation:swayb 4s ease-in-out infinite}.g-breathe{animation:breathe 8s ease-in-out infinite}.g-breathe.g-mirror{animation-name:breathem}.g-breathe-sm{animation:breathesm 4s ease-in-out infinite}.g-bob{animation:bob 1.1s ease-in-out infinite}
@keyframes swaya{50%{transform:scale(1.06) rotate(2deg)}}@keyframes swayb{50%{transform:scale(1.04) rotate(-2deg)}}
@keyframes breathe{25%{transform:scale(1.02) rotate(1deg)}50%{transform:none}75%{transform:scale(.98) rotate(-1deg)}}
@keyframes breathem{0%,50%,100%{transform:scaleX(-1)}25%{transform:scaleX(-1) scale(1.02) rotate(1deg)}75%{transform:scaleX(-1) scale(.98) rotate(-1deg)}}
@keyframes breathesm{50%{transform:scale(1.02) rotate(1deg)}}@keyframes bob{55%{transform:translateY(5px)}}
@keyframes flash{0%{left:-85px}33%,100%{left:calc(100% + 85px)}}@keyframes fade{from{opacity:0}}@keyframes up{from{opacity:0;transform:translateY(24px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.js .ga{opacity:1;transform:none;transition:none}.gcd-n{clip-path:none}.gcd .g-cd-b small,.gcd .g-cd-sep{opacity:.85}}
.static .gcd-n{clip-path:none;animation:none}.static .g-cd-b small,.static .g-cd-sep{opacity:.85}.static *{animation:none!important}`
}
