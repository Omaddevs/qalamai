// «Yoqut» — the burgundy-and-cream layout of the invitation page (shared/invite.js picks it when data.layout
// is 'ruby'). An envelope whose four paper flaps fly apart around a wax seal, a photo cover with flowers that
// bloom in, a letter, painted waves between burgundy and cream bands, a timeline under a peony, a venue card,
// a dress code with colour swatches and tilted looks, a contact card, and an answer form in a dialog.
// Sizes are in design units (--u: one pixel of a 390-wide phone), so it looks the same on every screen.
//
// The texts here are print labels of the invitation (its own language), not interface text.

const A = '/invite/ruby-'
const u = (n) => `calc(${n}*var(--u))`

/** Flower compositions: [file, x, y, w] on a canvas of the given size (from the original design). */
const HERO_FLOWERS = { w: 594, h: 273, list: [['8ruby', 41, 136, 136], ['noroot', 244, 80, 180], ['7uruby', 154, 107, 100], ['6druby', 111, 154, 137], ['4ruby', 192, 138, 149], ['2ruby', 329, 142, 180], ['1ruby', 357, 0, 259]] }
const BAND_FLOWERS = { w: 608, h: 200, list: [['8', 210, 40, 83], ['12', 0, 2, 203], ['7', 331, 144, 50], ['5', 336, 41, 42], ['11', 131, 36, 83], ['4', 321, 39, 164], ['6', 259, 60, 129], ['10', 131, 69, 118], ['9', 202, 87, 118], ['3', 400, 94, 130], ['2', 427, 18, 55], ['1', 427, 0, 181]] }

const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>'
const PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" stroke-linejoin="round"/></svg>'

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
 * @param h helpers from shared/invite.js: esc, para, autoDateText, eventDays, autoCalendarNote, inviteTitle, COPY
 */
export function rubyParts(h) {
  const { esc, para } = h

  const flowers = (set, cls) =>
    `<div class="r-fl ga ${cls}" style="aspect-ratio:${set.w}/${set.h}" aria-hidden="true">${set.list
      .map(([f, x, y, w], i) => `<img src="${A}${f}.webp" alt="" loading="lazy" style="left:${((x / set.w) * 100).toFixed(2)}%;top:${((y / set.h) * 100).toFixed(2)}%;width:${((w / set.w) * 100).toFixed(2)}%;--k:${i}">`)
      .join('')}</div>`
  /** A painted wave of the burgundy colour, pinned to the top or bottom edge; `show` is the part inside the section. */
  const wave = (edge, show, flip) => `<i class="r-wave${flip ? ' flip' : ''}" style="${edge}:${u(-Math.round(121 * (1 - show)))}" aria-hidden="true"></i>`
  const title = (t) => (t.trim() ? `<h2 class="r-title">${esc(t)}</h2>` : '')
  /** Paragraphs separated by an empty line. */
  const paras = (t, cls = 'r-text') => t.split(/\n\s*\n/).filter((x) => x.trim()).map((x) => `<p class="${cls}">${para(x.trim())}</p>`).join('')

  function hero(s, d, L, ctx) {
    const date = s.dateText.trim() || h.autoDateText(d)
    const names = [d.names.a, d.names.b].filter((x) => x.trim())
    const long = Math.max(...names.map((x) => [...x].length), 0)
    const size = long > 11 ? 46 : long > 8 ? 56 : 70
    const media = s.photo ? `<img class="r-bg" src="${esc(s.photo)}" alt="${esc(h.inviteTitle(d))}">` : ''
    const letter = s.verse || s.text || s.text2 || s.arabic
    return `<section id="s-${s.id}" class="r-hero${s.photo ? '' : ' no-ph'}">${media}<i class="r-shade"></i>
<div class="r-hero-in ga ga-up g-first">${s.top ? `<p class="r-sub">${esc(s.top)}</p>` : ''}<p class="r-date">${esc(date)}</p>
${names.length ? `<h1 class="r-names" style="font-size:${u(size)}">${names.map((n, k) => `${k ? `<span class="r-amp">${esc(d.names.and.trim() || '&')}</span>` : ''}<span>${esc(n)}</span>`).join('')}</h1>` : ''}</div>
<div class="r-hero-b"><i class="r-fade"></i><i class="r-band"></i>${flowers(HERO_FLOWERS, 'r-bloom')}</div></section>
${letter ? `<section class="r-sec r-dark r-letter"><div class="ga ga-up">${s.arabic ? `<p class="r-ar" dir="rtl" lang="ar">${esc(s.arabic)}</p>` : ''}${s.ref ? `<p class="r-ref">${esc(s.ref)}</p>` : ''}${s.verse ? `<h2 class="r-title">${para(s.verse)}</h2>` : ''}
<div class="r-letter-b">${[s.text, s.text2].filter((x) => x.trim()).map((x) => paras(x)).join('')}</div>${s.times ? `<p class="r-times">${esc(s.times)}</p>` : ''}</div></section>` : ''}`
  }

  function countdown(s, d, L) {
    const cells = L.units.map((x, k) => `${k ? '<span class="r-cd-sep">:</span>' : ''}<div class="r-cd-b"><b data-u="${k}">00</b><small>${esc(x)}</small></div>`).join('')
    return `<section id="s-${s.id}" class="r-sec r-light r-cd"><div class="ga ga-up">${title(s.title)}<div class="cd-grid r-cd-g" data-done="${esc(s.done)}">${cells}</div></div>${wave('bottom', 0.53, true)}</section>`
  }

  function program(s) {
    const rows = s.items.map((x, k) => `<li class="ga ga-up" style="--dl:${(k * 0.12).toFixed(2)}s"><b>${esc(x.time)}</b><i></i><span>${esc(x.title)}</span></li>`).join('')
    return `<section id="s-${s.id}" class="r-sec r-dark r-prog">${s.title.trim() ? `<h2 class="r-title ga ga-up">${esc(s.title)}</h2>` : ''}
${s.items.length ? `<div class="r-tl"><i class="r-tl-line"></i><img class="r-peony" src="${A}white-peony.webp" alt=""><ol>${rows}</ol></div>` : ''}</section>`
  }

  function location(s, d, L, ctx) {
    const where = [s.place, s.addr].filter((x) => x.trim()).join(', ')
    const href = s.map || (where ? `https://maps.google.com/?q=${encodeURIComponent(mapQuery(where))}` : '')
    const cap = `<div class="r-cap">${s.place ? `<h3>${esc(s.place)}</h3>` : ''}${s.addr ? `<p>${para(s.addr)}</p>` : ''}</div>`
    return `<section id="s-${s.id}" class="r-sec r-light r-loc"><div class="ga ga-up">${title(s.title)}
${s.photo ? `<div class="r-venue"><img src="${esc(s.photo)}" alt="${esc(s.place)}" loading="lazy">${cap}</div>` : `<div class="r-venue no-ph">${cap}</div>`}
${s.items.length ? `<div class="r-when">${s.items.map((x) => `<span><small>${esc(x.label)}</small><b>${esc(x.time)}</b></span>`).join('')}</div>` : ''}
${href && !ctx.static ? `<a class="r-btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(s.mapButton || 'Map')}</a>` : href ? `<span class="r-btn">${esc(s.mapButton || 'Map')}</span>` : ''}</div>${wave('bottom', 0.3)}</section>`
  }

  function calendar(s, d, L) {
    const days = h.eventDays(d)
    const first = days[0]
    const marked = new Set(days.filter((x) => x.m === first.m && x.y === first.y).map((x) => x.d))
    const lead = (new Date(Date.UTC(first.y, first.m, 1)).getUTCDay() + 6) % 7
    const count = new Date(Date.UTC(first.y, first.m + 1, 0)).getUTCDate()
    const cells = [...Array(lead).fill(''), ...Array.from({ length: count }, (_, i) => i + 1)]
    return `<section id="s-${s.id}" class="r-sec r-light r-cal"><div class="ga ga-up">${title(s.title)}${s.text ? paras(s.text) : ''}
<div class="r-cal-c"><p class="r-cal-m">${esc(L.months[first.m])} ${first.y}</p><div class="r-cal-g">${L.weekdays.map((w) => `<span class="wd">${esc(w)}</span>`).join('')}${cells
      .map((n) => `<span${n && marked.has(n) ? ' class="on"' : ''}>${n}</span>`)
      .join('')}</div><p class="r-cal-n">${esc(s.note.trim() || h.autoCalendarNote(d, L))}</p></div></div></section>`
  }

  /** Free text: the dress code (colours, looks) on burgundy, or the details card (a contact) on cream. */
  function text(s, d, L, ctx) {
    const contact = s.person || s.phone
    if (contact) {
      const parts = s.text.split(/\n\s*\n/).filter((x) => x.trim())
      const tel = s.phone.replace(/[^\d+]/g, '')
      return `<section id="s-${s.id}" class="r-sec r-light r-det">${wave('top', 0.39)}<div class="r-det-in ga ga-up">${title(s.title)}${parts[0] ? `<p class="r-text">${para(parts[0])}</p>` : ''}
<div class="r-contact">${s.person ? `<p class="r-text">${esc(s.person)}</p>` : ''}${s.phone ? `<a class="r-phone" href="tel:${esc(tel)}">${PHONE}${esc(s.phone)}</a>` : ''}</div>
${parts.slice(1).map((x) => `<p class="r-text">${para(x)}</p>`).join('')}</div>${wave('bottom', 0.83, true)}<div class="r-det-b"><i></i>${flowers(BAND_FLOWERS, 'r-bloom')}</div></section>`
    }
    return `<section id="s-${s.id}" class="r-sec r-dark r-dress"><div class="ga ga-up">${title(s.title)}${s.text ? paras(s.text, 'r-text r-intro') : ''}
${s.colors.length ? `<ul class="r-sw">${s.colors.map((c) => `<li style="background:${c}" title="${c}"></li>`).join('')}</ul>` : ''}</div>
${s.looks.length ? `<div class="r-looks">${s.looks.map((x, k) => `<div class="r-look ga ga-up${k % 2 ? ' rev' : ''}">${x.photo ? `<img src="${esc(x.photo)}" alt="${esc(x.title)}" loading="lazy" style="--tilt:${k % 2 ? -6 : 6}deg">` : '<span></span>'}<p>${x.title ? `<b>${esc(x.title)}</b><br>` : ''}${para(x.text)}</p></div>`).join('')}</div>` : ''}</section>`
  }

  function gift(s, d, L) {
    return `<section id="s-${s.id}" class="r-sec r-light r-gift"><div class="ga ga-up">${title(s.title)}${s.text ? paras(s.text) : ''}
${s.card ? `<div class="r-card"><b>${esc(s.card)}</b><button type="button" class="copy" data-copy="${esc(s.card.replace(/\s+/g, ''))}" aria-label="${esc(L.copy)}">${h.COPY}</button></div>` : ''}${s.holder ? `<p class="r-holder">${esc(s.holder)}</p>` : ''}<p class="hint" data-copied="${esc(L.copied)}"></p></div></section>`
  }

  function gallery(s) {
    return `<section id="s-${s.id}" class="r-sec r-dark r-gal">${title(s.title)}<div class="r-gal-g">${s.photos.map((p, k) => `<button type="button" class="gal-i ga ga-up" style="--dl:${(k % 4) * 0.08}s" data-src="${esc(p)}"><img src="${esc(p)}" alt="" loading="lazy"></button>`).join('')}</div></section>`
  }

  function rsvp(s, d, L, ctx) {
    const mid = `rm-${s.id}`
    const form = `<form class="rs r-form" novalidate>
<label class="r-f"><span>${esc(L.name)}</span><input name="name" maxlength="80" autocomplete="name"></label>
<fieldset class="r-f"><legend>${esc(L.attend)}</legend><label class="r-opt"><input type="radio" name="answer" value="yes" checked><span>${esc(s.yes)}</span></label><label class="r-opt"><input type="radio" name="answer" value="no"><span>${esc(s.no)}</span></label></fieldset>
${s.guests ? `<label class="r-f"><span>${esc(L.guests)}</span><select name="guests">${Array.from({ length: 10 }, (_, k) => `<option value="${k + 1}">${k + 1}${k === 9 ? '+' : ''}</option>`).join('')}</select></label>` : ''}
<label class="r-f"><span>${esc(L.note)}</span><textarea name="note" rows="2" maxlength="300"></textarea></label>
<button type="submit" class="r-submit">${esc(s.button)}</button><p class="rs-msg" role="status"></p></form><p class="rs-done" hidden>${esc(s.thanks)}</p>`
    return `<section id="s-${s.id}" class="r-sec r-dark r-rsvp"><div class="ga ga-up">${title(s.title)}${s.text ? paras(s.text, 'r-text r-intro') : ''}
<button type="button" class="r-open" data-gopen="${mid}">${esc(L.answer)}</button></div></section>
${ctx.static ? '' : `<div class="g-modal r-modal" id="${mid}" hidden><div class="r-dlg" role="dialog" aria-modal="true" aria-label="${esc(s.title)}"><button type="button" class="r-x" data-gclose aria-label="${esc(L.close)}">${CLOSE}</button>${s.title ? `<h3>${esc(s.title)}</h3>` : ''}${s.text ? `<p class="r-dlg-t">${para(s.text)}</p>` : ''}${form}</div></div>`}`
  }

  function footer(s, d) {
    const names = [d.names.a, d.names.b].filter((x) => x.trim())
    return `<section id="s-${s.id}" class="r-sec r-dark r-foot"><div class="r-foot-in ga ga-up">${title(s.title)}${names.length ? `<p class="r-sign">${names.map(esc).join(` ${esc(d.names.and.trim() || '&')} `)}</p>` : ''}${s.text ? paras(s.text) : ''}</div>
${s.photo ? `<div class="r-foot-ph"><img src="${esc(s.photo)}" alt="" loading="lazy"><i></i></div>` : `<img class="r-foot-seal ga ga-zoom" src="${A}wax-seal.webp" alt="">`}</section>`
  }

  const SECTIONS = { hero, countdown, program, location, calendar, gift, gallery, rsvp, footer, text }
  const section = (s, d, L, ctx) => (SECTIONS[s.type] ?? text)(s, d, L, ctx)

  /** The envelope: four paper flaps around a wax seal; they fly off to the four sides. */
  function cover(d, L, shown) {
    return `<div class="cover r-env${shown ? '' : ' gone'}" role="button" tabindex="0" aria-label="${esc(d.cover.button || L.open)}">
<img class="r-flap l" src="${A}polygon-4.webp" alt=""><img class="r-flap r" src="${A}polygon-3.webp" alt=""><img class="r-flap b" src="${A}polygon-2-1.webp" alt=""><img class="r-flap t" src="${A}polygon-1-3.webp" alt="">
<div class="r-env-c">${d.cover.subtitle || d.cover.top ? `<p class="r-env-s">${esc(d.cover.subtitle || d.cover.top)}</p>` : ''}<img class="r-seal" src="${A}wax-seal.webp" alt=""><span>${esc(d.cover.button || L.open)}</span></div></div>`
  }

  return { section, cover }
}

/** The ruby stylesheet. Theme: bg burgundy bands · band cream bands · ink text on cream · text on burgundy · soft second text on burgundy · accent buttons on cream · page around the column. */
export function rubyCss(d, f, rgba) {
  const t = d.theme
  const q = (n) => `'${n}'`
  return `:root{--bg:${t.bg};--band:${t.band};--ink:${t.ink};--text:${t.text};--soft:${t.soft};--accent:${t.accent};--page:${t.page};
--u:calc(min(100vw,480px)/390);--fn:${q(f.names)},'Cormorant Garamond',Georgia,serif;--fh:${q(f.head)},'Cormorant Garamond',Georgia,serif;--fb:${q(f.body)},Georgia,serif;--fo:'Ovo','Cormorant Garamond',Georgia,serif;
--k:${f.scale};--bg0:${rgba(t.bg, 0)};--t70:${rgba(t.text, 0.7)};--i15:${rgba(t.ink, 0.15)}}
*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;scroll-behavior:smooth}html.locked,html.locked body{overflow:hidden;height:100%}
body{margin:0;min-height:100vh;background:var(--page);font-family:var(--fb);color:var(--ink);-webkit-font-smoothing:antialiased;overflow-x:hidden}
img{display:block;max-width:100%}button{font:inherit;color:inherit;cursor:pointer}h1,h2,h3,p{margin:0}
.qi{position:relative;width:min(100vw,480px);min-height:100vh;margin:0 auto;background:var(--bg);overflow:hidden;box-shadow:0 25px 60px rgba(0,0,0,.3)}
.r-sec{position:relative;overflow:hidden;padding:0 ${u(20)};text-align:center}.r-dark{background:var(--bg);color:var(--text)}.r-light{background:var(--band);color:var(--ink)}
.r-title{position:relative;z-index:1;font-family:var(--fh);font-weight:500;font-size:${u(36)};line-height:1.35}
.r-text{position:relative;z-index:1;max-width:${u(330)};margin:${u(14)} auto 0;font-size:calc(${u(19)}*var(--k));line-height:1.3}
.r-wave{position:absolute;z-index:0;left:50%;width:${u(630)};height:${u(121)};translate:-50% 0;pointer-events:none;background:var(--bg);-webkit-mask:url(${'/invite/ruby-divider.svg'}) center/100% 100% no-repeat;mask:url(${'/invite/ruby-divider.svg'}) center/100% 100% no-repeat}.r-wave.flip{transform:rotate(180deg)}
/* hero */
.r-hero{position:relative;height:${u(720)};overflow:hidden;background:radial-gradient(120% 70% at 50% 30%,${rgba(t.text, 0.16)},transparent 70%),var(--bg);color:#fff;text-align:center}
.r-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;max-width:none}.r-shade{position:absolute;inset:0;background:#000;opacity:.4}.no-ph .r-shade{display:none}
.r-hero-in{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;padding-top:${u(84)}}
.r-sub{font-family:var(--fh);font-weight:500;font-size:${u(36)};line-height:1}.r-date{margin-top:${u(12)};font-family:var(--fb);font-weight:700;font-size:${u(24)};letter-spacing:.04em}
.r-names{margin-top:${u(96)};display:flex;flex-direction:column;align-items:center;font-family:var(--fn);font-weight:500;line-height:.92}.r-amp{margin:${u(4)} 0;font-size:.62em;line-height:1.1}
.r-hero-b{position:absolute;z-index:3;left:50%;bottom:0;width:${u(437)};transform:translateX(-50%)}
.r-fade{position:absolute;left:0;right:0;bottom:${u(50)};height:${u(85)};background:linear-gradient(0deg,var(--bg),var(--bg0))}.r-band{position:absolute;left:0;right:0;bottom:0;height:${u(50)};background:var(--bg)}
.r-fl{position:relative;width:100%;pointer-events:none}.r-fl img{position:absolute;height:auto;max-width:none;filter:drop-shadow(0 6px 10px rgba(0,0,0,.18))}.r-hero-b .r-fl{margin-bottom:${u(-8)}}
.js .r-bloom{opacity:1;transform:none}.js .r-bloom img{opacity:0;transform:translateY(${u(24)}) scale(.92);transition:opacity .9s ease,transform .9s ease;transition-delay:calc(.5s + var(--k)*.1s)}.js .r-bloom.in img{opacity:1;transform:none}
/* letter */
.r-letter{padding-top:${u(20)};padding-bottom:${u(60)}}.r-letter-b{max-width:${u(320)};margin:${u(14)} auto 0;display:flex;flex-direction:column;gap:${u(8)}}
.r-ar{font-size:${u(25)};margin-bottom:${u(4)}}.r-ref{font-size:${u(14)};opacity:.8;margin-bottom:${u(12)}}.r-times{margin-top:${u(18)};font-size:${u(13)};letter-spacing:.24em;text-transform:uppercase;color:var(--soft)}
/* countdown */
.r-cd{padding-top:${u(70)};padding-bottom:${u(64)}}
.r-cd-g{display:flex;justify-content:center;align-items:center;gap:${u(4)};margin:${u(28)} 0 ${u(36)};font-family:var(--fo);color:var(--ink)}
.r-cd-b{display:flex;flex-direction:column;align-items:center;min-width:${u(66)}}.r-cd-b b{font-weight:400;font-size:${u(42)};line-height:1.1}.r-cd-b small{margin-top:${u(8)};font-size:${u(16)}}
.r-cd-sep{font-size:${u(46)};line-height:1;margin-top:${u(-34)}}.r-cd .cd-done{margin:${u(28)} 0 ${u(36)};font-family:var(--fo);font-size:${u(26)}}
/* program */
.r-prog{padding-top:${u(40)};padding-bottom:${u(56)}}.r-tl{position:relative;max-width:${u(310)};margin:${u(18)} auto 0}
.r-tl-line{position:absolute;left:50%;top:${u(20)};bottom:${u(10)};width:1px;background:var(--t70);transform:translateX(-50%)}
.r-peony{position:absolute;left:50%;top:${u(6)};width:${u(58)};transform:translateX(-50%);z-index:2;filter:drop-shadow(0 4px 8px rgba(0,0,0,.25))}
.r-tl ol{list-style:none;margin:0;padding:${u(28)} 0 0;display:flex;flex-direction:column;gap:${u(50)}}
.r-tl li{display:grid;grid-template-columns:1fr ${u(24)} 1fr;align-items:center;column-gap:${u(24)}}
.r-tl li b{justify-self:end;font-family:var(--fb);font-weight:700;font-size:${u(29)};line-height:1;color:var(--text)}
.r-tl li i{justify-self:center;position:relative;z-index:1;width:${u(8)};height:${u(8)};background:var(--text);transform:rotate(45deg)}.r-tl li:first-child i{visibility:hidden}
.r-tl li span{justify-self:start;text-align:left;font-size:calc(${u(20)}*var(--k));line-height:1.1;color:var(--soft)}
/* location */
.r-loc{padding-top:${u(40)};padding-bottom:${u(72)}}.r-venue{position:relative;max-width:${u(380)};margin:${u(6)} auto 0}.r-venue>img{width:100%;height:auto}
.r-cap{position:absolute;top:7%;left:0;right:0;padding:0 ${u(40)};color:#000}.r-venue.no-ph .r-cap{position:static;padding:${u(8)} 0 0}
.r-cap h3{font-weight:500;font-size:${u(20)};line-height:1.45}.r-cap p{margin-top:${u(4)};font-size:${u(16)};line-height:1.25}
.r-when{display:flex;flex-wrap:wrap;justify-content:center;gap:${u(6)} ${u(26)};margin-top:${u(14)}}.r-when span{display:flex;flex-direction:column}.r-when small{font-size:${u(12)};letter-spacing:.16em;text-transform:uppercase;opacity:.75}.r-when b{font-family:var(--fo);font-weight:400;font-size:${u(25)};color:var(--accent)}
.r-btn{display:inline-block;margin-top:${u(18)};padding:${u(6)} ${u(22)};border:1px solid var(--accent);border-radius:999px;color:var(--accent);font-size:${u(18)};text-decoration:none;transition:background .25s,color .25s}.r-btn:hover{background:var(--accent);color:var(--band)}
/* dress code */
.r-dress{padding-top:${u(30)};padding-bottom:${u(60)}}.r-intro{max-width:${u(320)}}
.r-sw{list-style:none;display:flex;flex-wrap:wrap;justify-content:center;gap:${u(12)};margin:${u(26)} 0 0;padding:0}.r-sw li{width:${u(54)};height:${u(54)};border-radius:50%;border:1px solid var(--text)}
.r-looks{max-width:${u(380)};margin:${u(30)} auto 0;display:flex;flex-direction:column;gap:${u(12)}}
.r-look{display:grid;grid-template-columns:${u(160)} 1fr;align-items:center;gap:${u(18)};text-align:left}.r-look.rev{grid-template-columns:1fr ${u(160)}}.r-look.rev img,.r-look.rev>span{order:2}.r-look.rev p{text-align:right}
.r-look img{width:100%;transform:rotate(var(--tilt));filter:drop-shadow(0 10px 18px rgba(0,0,0,.35))}.r-look p{font-size:calc(${u(17)}*var(--k));line-height:1.25;color:var(--text)}.r-look b{font-weight:600}
/* details */
.r-det{padding:0}.r-det-in{position:relative;z-index:1;max-width:${u(370)};margin:0 auto;padding:${u(76)} ${u(20)} 0;color:#000}.r-det .r-title{color:var(--ink)}
.r-contact{margin-top:${u(18)}}.r-contact .r-text{margin-top:0}
.r-phone{display:inline-flex;align-items:center;gap:${u(8)};margin-top:${u(6)};font-family:var(--fo);font-size:${u(23)};color:var(--accent);text-decoration:none}.r-phone svg{width:${u(20)};height:${u(20)}}
.r-det-b{position:relative;z-index:1;width:${u(420)};max-width:none;margin:${u(30)} 0 0 50%;transform:translateX(-50%)}.r-det-b>i{position:absolute;left:-50%;right:-50%;bottom:0;height:${u(54)};background:var(--bg)}
/* gift, calendar, gallery */
.r-gift,.r-cal{padding-top:${u(56)};padding-bottom:${u(60)}}
.r-card{display:inline-flex;align-items:center;gap:${u(10)};margin-top:${u(18)};padding:${u(10)} ${u(12)} ${u(10)} ${u(18)};border:1px solid var(--accent);border-radius:${u(12)}}
.r-card b{font-family:var(--fo);font-weight:400;font-size:${u(21)};white-space:nowrap;color:var(--accent)}
.copy{display:grid;place-items:center;width:${u(32)};height:${u(32)};padding:0;border:1px solid var(--accent);border-radius:${u(8)};background:none;color:var(--accent)}.copy svg{width:${u(15)};height:${u(15)}}
.r-holder{margin-top:${u(10)};font-size:${u(14)};letter-spacing:.14em;text-transform:uppercase}.hint{min-height:${u(18)};margin-top:${u(6)};font-size:${u(15)}}
.r-cal-c{max-width:${u(300)};margin:${u(22)} auto 0;padding:${u(16)} ${u(12)};border:1px solid var(--i15);border-radius:${u(16)};background:#fff}
.r-cal-m{font-family:var(--fo);font-size:${u(23)};color:var(--accent)}.r-cal-g{display:grid;grid-template-columns:repeat(7,1fr);gap:${u(3)};margin-top:${u(12)}}
.r-cal-g span{display:flex;align-items:center;justify-content:center;height:${u(34)};border-radius:50%;font-family:var(--fo);font-size:${u(16)}}.r-cal-g .wd{height:auto;font-family:var(--fb);font-size:${u(12)};font-weight:600;opacity:.6}
.r-cal-g .on{background:var(--accent);color:var(--band)}.r-cal-n{margin-top:${u(12)};font-size:${u(17)}}
.r-gal{padding-top:${u(40)};padding-bottom:${u(50)}}.r-gal-g{display:grid;grid-template-columns:1fr 1fr;gap:${u(8)};margin-top:${u(18)}}
.gal-i{padding:${u(3)};border:1px solid var(--t70);overflow:hidden;cursor:zoom-in;background:none}.gal-i img{width:100%;aspect-ratio:3/4;object-fit:cover}
.gal-i:first-child:nth-last-child(odd){grid-column:1/-1}.gal-i:first-child:nth-last-child(odd) img{aspect-ratio:4/3}
.lb{position:fixed;inset:0;z-index:2100;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.88);cursor:zoom-out}.lb img{max-height:90vh}
/* rsvp */
.r-rsvp{padding-top:${u(16)};padding-bottom:${u(54)}}.r-intro{margin-left:auto;margin-right:auto}
.r-open{margin-top:${u(26)};min-width:${u(150)};height:${u(44)};padding:0 ${u(26)};border:1px solid var(--text);background:var(--text);color:var(--bg);font-size:${u(21)};transition:background .25s,color .25s}.r-open:hover{background:transparent;color:var(--text)}
.g-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;overflow-y:auto;background:rgba(0,0,0,.8);animation:fade .3s ease both}.g-modal[hidden]{display:none}
.r-dlg{position:relative;width:100%;max-width:460px;margin:auto 0;padding:44px 28px 32px;background:#fffaf8;color:#3a3a3a;text-align:left;animation:rise .35s ease both}
.r-x{position:absolute;top:10px;right:10px;width:36px;height:36px;padding:6px;border:0;background:none}.r-x svg{width:100%;height:100%;stroke:#3a3a3a;stroke-width:1.6;fill:none}
.r-dlg h3{font-family:var(--fh);font-weight:500;font-size:30px;line-height:1.2;text-align:center;color:var(--accent)}.r-dlg-t{margin-top:8px;font-size:17px;line-height:1.3;text-align:center}
.r-form{margin-top:22px;display:flex;flex-direction:column;gap:18px}.rs[hidden],.rs-done[hidden]{display:none!important}
.r-f{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;border:0}.r-f>span,.r-f legend{padding:0;font-size:18px}
.r-f input,.r-f select,.r-f textarea{min-height:50px;padding:10px 14px;border:1px solid #c9c9c9;border-radius:5px;background:#fff;color:#4f4f4f;font:inherit;font-size:17px;outline:none;transition:border-color .2s}
.r-f textarea{min-height:72px;resize:vertical}.r-f input:focus,.r-f select:focus,.r-f textarea:focus{border-color:var(--accent)}
.r-opt{display:flex;align-items:center;gap:10px;margin-top:6px;font-size:17px;cursor:pointer}.r-opt input{width:18px;height:18px;min-height:0;accent-color:var(--accent)}
.r-submit{height:52px;border:0;border-radius:5px;background:var(--accent);color:#fffaf8;font-size:20px;transition:opacity .2s}.r-submit:hover{opacity:.88}.r-submit:disabled{opacity:.6;cursor:wait}
.rs-msg{min-height:18px;font-size:15px;text-align:center;color:#c0392b}.rs-done{margin-top:24px;font-size:21px;text-align:center;color:var(--accent)}
/* footer */
.r-foot{padding:${u(14)} 0 0}.r-foot-in{position:relative;z-index:2;padding:0 ${u(20)}}.r-sign{margin-top:${u(6)};font-family:var(--fn);font-size:${u(28)};line-height:1.5;color:var(--text)}
.r-foot-ph{position:relative;max-width:${u(450)};margin:${u(-30)} auto 0}.r-foot-ph img{width:100%}.r-foot-ph i{position:absolute;inset:0;background:linear-gradient(180deg,var(--bg) 0%,var(--bg) 8%,var(--bg0) 38%)}
.r-foot-seal{width:${u(120)};margin:${u(26)} auto ${u(40)};filter:drop-shadow(0 8px 14px rgba(0,0,0,.3))}
.made{display:block;padding:16px 0 24px;background:var(--bg);font-family:system-ui,sans-serif;font-size:11px;letter-spacing:.08em;text-align:center;color:var(--text);opacity:.6;text-decoration:none}
/* envelope */
.cover.r-env{position:fixed;inset:0;z-index:1000;overflow:hidden;cursor:pointer;outline:none;background:${rgba(t.band, 0.9)};transition:opacity .6s ease .8s,visibility 0s linear 1.4s}.cover.r-env.gone{opacity:0;visibility:hidden;pointer-events:none}
.r-flap{position:absolute;max-width:none;object-fit:fill;pointer-events:none;user-select:none;filter:drop-shadow(0 0 18px rgba(0,0,0,.18));transition:transform 1.1s cubic-bezier(.65,0,.35,1)}
.r-flap.l{top:-2%;left:-3%;width:55%;height:104%}.r-flap.r{top:-2%;right:-3%;width:55%;height:104%}.r-flap.b{left:-2%;bottom:-1%;width:104%;height:69%}.r-flap.t{top:-1%;left:-2%;width:104%;height:51%}
.r-env-c{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:4px;transition:transform .6s ease,opacity .5s ease}
.r-seal{width:clamp(120px,30vw,170px);filter:drop-shadow(0 8px 14px rgba(0,0,0,.25));animation:pulse 2.4s ease-in-out infinite}
.r-env-c span{font-family:var(--fh);font-size:20px;line-height:1.55;color:var(--accent);letter-spacing:.02em}
.r-env-s{position:absolute;bottom:calc(100% + 14px);white-space:nowrap;font-family:var(--fb);font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:var(--accent);opacity:.85}
.r-env.opening{opacity:0;pointer-events:none}.r-env.opening .r-env-c{opacity:0;transform:translate(-50%,-50%) scale(1.3)}
.r-env.opening .r-flap.t{transform:translateY(-105%)}.r-env.opening .r-flap.b{transform:translateY(105%)}.r-env.opening .r-flap.l{transform:translateX(-105%)}.r-env.opening .r-flap.r{transform:translateX(105%)}
/* music */
.mute{position:fixed;right:max(16px,calc(50vw - min(50vw,240px) + 16px));bottom:calc(18px + env(safe-area-inset-bottom));z-index:900;display:grid;place-items:center;width:56px;height:56px;padding:0;border:0;border-radius:50%;background:var(--bg);color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.25)}
.mute svg{width:24px;height:24px}.mute[hidden]{display:none}
/* entrance */
.js .ga{opacity:0;transition:opacity 1s ease var(--dl,0s),transform 1s ease var(--dl,0s)}.js .ga-up{transform:translateY(${u(30)})}.js .ga-zoom{transform:scale(.9)}.js .ga.in{opacity:1;transform:none}
.js .g-first{transition-duration:1.4s;--dl:.4s}
@keyframes pulse{50%{transform:scale(1.05)}}@keyframes fade{from{opacity:0}}@keyframes rise{from{opacity:0;transform:translateY(24px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.js .ga,.js .r-bloom img{opacity:1;transform:none;transition:none}}
.static *{animation:none!important}`
}
