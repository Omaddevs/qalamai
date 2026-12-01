import { useEffect, useMemo, useRef, useState } from 'react'
import AssetImg from '../components/AssetImg.jsx'
import ProBadge from '../components/ProBadge.jsx'
import { Search, SlidersHorizontal, Play, CloudUpload, Wand2, X, Check, Link2, Loader2, Plus } from 'lucide-react'
import { isImageLink } from './linkImage.js'
import { CoinPrice } from '../components/Coins.jsx'
import { COIN_COSTS } from '../coins.js'
import { APPS } from '../data.js'
import { AppTile, Dropdown } from '../components/ui.jsx'
import { SCRIPTS } from '../lib/alifbo.js'
import Slide from './Slide.jsx'
import { BRAND_COLORS, CATEGORIES, TEMPLATES, deckTheme, getTemplate } from './templates.js'
import { loadDesigns, timeAgo } from '../store.js'
import { DesignThumb } from '../home/DesignCard.jsx'
import { isKit } from '../creators/kitTypes.js'
import { kindLabel } from '../i18n/kinds.js'
import { t } from '../i18n/index.js'
import { fontCss, loadFonts } from './fonts.js'
import { COMBOS } from './fontCombos.js'

const sampleSlide = (tpl) => ({ id: tpl.id, type: 'title', ...tpl.sample, elements: [] })

export function TemplateCard({ tpl, active, onClick }) {
  const slide = useMemo(() => sampleSlide(tpl), [tpl])
  return (
    <button className={`tpl-card ${active ? 'active' : ''}`} onClick={onClick} title={`${tpl.name}${tpl.pro ? ' · Pro' : ''}`}>
      <Slide slide={slide} theme={tpl.theme} preview />
      {tpl.video && (
        <span className="tpl-play">
          <Play size={11} fill="currentColor" />
        </span>
      )}
      {tpl.pro && (
        <ProBadge size="xs" className="tpl-pro" />
      )}
      {active && (
        <span className="tpl-check">
          <Check size={12} strokeWidth={3} />
        </span>
      )}
    </button>
  )
}

function PanelHead({ title, children }) {
  return (
    <div className="pn-head">
      <h3>{title}</h3>
      {children}
    </div>
  )
}

/* ───────── Shablonlar ───────── */
export function TemplatesPanel({ currentId, recent, onApply }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [proOnly, setProOnly] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const filtering = q.trim() || cat !== 'all' || proOnly || showAll
  const results = TEMPLATES.filter((t) => {
    const hay = `${t.name} ${t.sample.title} ${t.sample.subtitle}`.toLowerCase()
    return (
      (cat === 'all' || t.cat === cat) &&
      (!proOnly || t.pro) &&
      (!q.trim() || hay.includes(q.trim().toLowerCase()))
    )
  })

  const grid = (list) => (
    <div className="tpl-grid">
      {list.map((t) => (
        <TemplateCard key={t.id} tpl={t} active={t.id === currentId} onClick={() => onApply(t.id)} />
      ))}
    </div>
  )

  return (
    <>
      <div className="pn-search">
        <Search size={17} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Şablonlarni qidiring" />
        {q && (
          <button className="pn-icon" onClick={() => setQ('')} aria-label="Tozalaş">
            <X size={15} />
          </button>
        )}
        <Dropdown
          align="right"
          button={({ toggle, open }) => (
            <button className={`pn-icon ${open || proOnly ? 'on' : ''}`} onClick={toggle} aria-label="Filtr">
              <SlidersHorizontal size={16} />
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="pop-label">Filtr</div>
              <button className="menu-item" onClick={() => { setProOnly(false); close() }}>
                Barça şablonlar {!proOnly && <Check size={15} />}
              </button>
              <button className="menu-item" onClick={() => { setProOnly(true); close() }}>
                Faqat Premium {proOnly && <Check size={15} />}
              </button>
            </>
          )}
        </Dropdown>
      </div>

      <div className="pn-chips">
        {CATEGORIES.map((c) => (
          <button key={c.id} className={`pn-chip ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="pn-scroll">
        {filtering ? (
          <>
            <PanelHead title={showAll && !q.trim() && cat === 'all' && !proOnly ? 'Barça şablonlar' : `Natijalar · ${results.length}`}>
              <button
                className="pn-link"
                onClick={() => {
                  setShowAll(false)
                  setQ('')
                  setCat('all')
                  setProOnly(false)
                }}
              >
                Orqaga
              </button>
            </PanelHead>
            {results.length ? grid(results) : <p className="pn-empty">Heç narsa topilmadi. Boşqa söz bilan qidiring.</p>}
          </>
        ) : (
          <>
            <PanelHead title="Yaqinda işlatilgan">
              <button className="pn-link" onClick={() => setShowAll(true)}>
                Hammasi
              </button>
            </PanelHead>
            {grid(recent.map(getTemplate))}
            <PanelHead title="Siz uçun şablonlar" />
            {grid(TEMPLATES.filter((t) => !recent.includes(t.id)))}
          </>
        )}
      </div>
    </>
  )
}

/* ───────── Qalam AI ───────── */
const IDEAS = ['Özbekistonda turizm', 'Iqlim özgarişi', 'Kiberxavfsizlik asoslari', 'Amir Temur davri']

export function AiPanel({ onGenerate, busy = null }) {
  const [topic, setTopic] = useState('')
  const [count, setCount] = useState(6)
  return (
    <div className="pn-scroll">
      <div className="ai-hero">
        <Wand2 size={18} />
        <div>
          <b>Mavzuni yozing — qolganini Qalam qiladi</b>
          <p>Taqdimot tuzilmasi va matni avtomatik yaratiladi. Dizayn joriy şablondan olinadi.</p>
        </div>
      </div>
      <textarea
        className="pn-textarea"
        rows={4}
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        placeholder="Masalan: Özbekistonda yaşil energetikaning rivojlanişi"
      />
      <div className="pn-label">Ideyalar</div>
      <div className="pn-chips wrap">
        {IDEAS.map((i) => (
          <button key={i} className="pn-chip" onClick={() => setTopic(i)}>
            {i}
          </button>
        ))}
      </div>
      <div className="pn-label">Slaydlar soni</div>
      <div className="seg full">
        {[6, 10, 15].map((n) => (
          <button key={n} className={count === n ? 'on' : ''} onClick={() => setCount(n)}>
            {n} ta
          </button>
        ))}
      </div>
      <button className="btn primary block" disabled={!topic.trim() || Boolean(busy)} onClick={() => onGenerate(topic.trim(), count)}>
        <Wand2 size={15} />{' '}
        {busy ? (
          <>QalamAI yozmoqda · {busy.written}/{busy.total}</>
        ) : (
          <>
            Taqdimot yaratiş · <CoinPrice cost={COIN_COSTS.prezentatsiya.cost} size={14} />
          </>
        )}
      </button>
      <p className="pn-note">
        {busy ? 'Slaydlar birma-bir paydo böladi. Yangi taqdimot joriy slaydlar örnini egallaydi — Ctrl+Z bilan qaytariş mumkin.' : 'Yangi taqdimot joriy slaydlar örnini egallaydi. Dizayn joriy şablondan olinadi.'}
      </p>
    </div>
  )
}

/* ───────── Matn ───────── */
const TEXT_PRESETS = [
  { text: 'Sarlavha qöşiş', size: 5, weight: 700, cls: 'big' },
  { text: 'Kiçik sarlavha qöşiş', size: 3, weight: 600, cls: 'mid' },
  { text: 'Oddiy matn qöşiş', size: 1.8, weight: 400, cls: 'small' },
]
const QUICK = ['Eʼtiboringiz uçun rahmat!', 'Savollar?', '1-bob', 'Xulosa', 'Manba: stat.uz']

/** One font pairing: its two fonts load when the card comes into view. */
function ComboCard({ combo, onAdd }) {
  const ref = useRef(null)
  const { head, sub } = combo
  useEffect(() => {
    const n = ref.current
    if (!n) return undefined
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      loadFonts([head.family, sub.family])
      io.disconnect()
    }, { rootMargin: '150px 0px' })
    io.observe(n)
    return () => io.disconnect()
  }, [head.family, sub.family])
  const style = (p) => ({
    fontFamily: fontCss(p.family),
    fontWeight: p.weight,
    fontStyle: p.italic ? 'italic' : 'normal',
    textTransform: p.upper ? 'uppercase' : 'none',
    letterSpacing: `${p.ls ?? 0}em`,
  })
  const h = t(`fp.c.h${combo.h}`)
  const s = t(`fp.c.s${combo.s}`)
  return (
    <button ref={ref} type="button" className="combo" onClick={() => onAdd(combo, h, s)} title={`${head.family} + ${sub.family}`}>
      <span className="combo-h" style={style(head)}>{h}</span>
      <span className="combo-s" style={style(sub)}>{s}</span>
    </button>
  )
}

/** A pairing → two centred text elements, the line under the heading. */
function comboEls({ head, sub }, h, s) {
  const el = (p, text, size, y) => ({
    kind: 'text',
    text,
    font: fontCss(p.family),
    weight: p.weight,
    size,
    align: 'center',
    x: 15,
    y,
    w: 70,
    ...(p.italic ? { italic: true } : {}),
    ...(p.upper ? { upper: true } : {}),
    ...(p.ls ? { ls: p.ls } : {}),
  })
  return [el(head, h, 5.2, 36), el(sub, s, 1.9, 54)]
}

export function TextPanel({ onAdd, onAddMany }) {
  return (
    <div className="pn-scroll">
      <div className="text-presets">
        {TEXT_PRESETS.map((p) => (
          <button key={p.cls} className={`text-preset ${p.cls}`} onClick={() => onAdd({ text: p.text.replace(' qöşiş', ''), size: p.size, weight: p.weight })}>
            {p.text}
          </button>
        ))}
      </div>
      <PanelHead title={t('fp.combos')} />
      <div className="combos">
        {COMBOS.map((c, i) => (
          <ComboCard key={i} combo={c} onAdd={(combo, h, s) => onAddMany(comboEls(combo, h, s))} />
        ))}
      </div>
      <PanelHead title="Tezkor matnlar" />
      <div className="pn-chips wrap">
        {QUICK.map((t) => (
          <button key={t} className="pn-chip" onClick={() => onAdd({ text: t, size: 2.6, weight: 600 })}>
            {t}
          </button>
        ))}
      </div>
      <p className="pn-note">Qöşilgan matnni tahrirlaş uçun ustiga ikki marta bosing.</p>
    </div>
  )
}

/* ───────── Brend ───────── */
export function BrandPanel({ accent, defaultAccent, onAccent }) {
  return (
    <div className="pn-scroll">
      <div className="pro-banner">
        <ProBadge size="md" label={false} />
        <div>
          <b>Brend töplami — Premium</b>
          <p>Bir marta coin sotib olganlarga oçiq: ranglar, logotip va şriftlaringizni saqlang. Demo rejimda ranglar oçiq.</p>
        </div>
      </div>
      <PanelHead title="Brend ranglari" />
      <div className="swatches">
        {BRAND_COLORS.map((c) => (
          <button key={c} className={`swatch ${accent === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onAccent(c)} aria-label={c} />
        ))}
      </div>
      <button className="pn-link" onClick={() => onAccent(null)}>
        Şablon rangiga qaytariş
        <span className="swatch xs" style={{ background: defaultAccent }} />
      </button>
    </div>
  )
}

/* ───────── Yuklash ───────── */
export function UploadsPanel({ uploads, onUpload, onAdd, onLink }) {
  const input = useRef(null)
  const [drag, setDrag] = useState(false)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const take = (files) => [...files].filter((f) => f.type.startsWith('image/')).forEach(onUpload)
  const submit = async (e) => {
    e.preventDefault()
    if (!isImageLink(link) || busy) return
    setBusy(true)
    try {
      if (await onLink(link.trim())) setLink('')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pn-scroll">
      {/* a picture from the internet: an image address, a Google image result or a page link */}
      <form className="upl-link" onSubmit={submit}>
        <span className="upl-link-ico"><Link2 size={16} /></span>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder={t('il.placeholder')}
          aria-label={t('il.placeholder')}
          inputMode="url"
          spellCheck={false}
        />
        <button type="submit" disabled={!isImageLink(link) || busy}>
          {busy ? <Loader2 size={15} className="spin" /> : t('il.add')}
        </button>
      </form>
      <p className="upl-link-hint">{t('il.hint')}</p>
      <button
        className={`dropzone ${drag ? 'drag' : ''}`}
        onClick={() => input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files) }}
      >
        <CloudUpload size={22} />
        <b>Rasm yuklaş</b>
        <span>PNG, JPG yoki SVG — bosing yoki şu yerga taşlang</span>
      </button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      {uploads.length > 0 && (
        <>
          <PanelHead title="Yuklanganlar" />
          <div className="upl-grid">
            {uploads.map((u) => (
              <button key={u.id} className="upl" onClick={() => onAdd(u)}>
                <AssetImg src={u.src} alt={u.name} />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/* ───────── Alifbo ───────── */
export function AlifboPanel({ onConvert }) {
  return (
    <div className="pn-scroll">
      <p className="pn-text">
        Butun taqdimotdagi matnlarni bir tugmada boşqa alifboga ötkazing. Har bir matn alifbosi avtomatik aniqlanadi.
      </p>
      <div className="alifbo-btns">
        {SCRIPTS.map((s) => (
          <button key={s.id} className="alifbo-btn" onClick={() => onConvert(s.id)}>
            <span className="alifbo-sample">{s.id === 'old' ? 'Oʻ gʻ sh ch' : s.id === 'new' ? 'Ö Ğ Ş Ç' : 'Ў Ғ Ш Ч'}</span>
            {s.label}
          </button>
        ))}
      </div>
      <p className="pn-note">Bekor qiliş uçun Ctrl/⌘ + Z.</p>
    </div>
  )
}

/* ───────── Loyihalar ───────── */
/**
 * «Loyihalar»: the user's other designs. A click opens one; a presentation can also be opened up here
 * to pick some of its slides (or all) and copy them into this deck, after the current slide — they
 * take this deck's design. Logo, bio and CV kits have no slides: they only open.
 */
export function ProjectsPanel({ currentId, onOpen, onInsert }) {
  const designs = useMemo(() => loadDesigns().filter((d) => d.id !== currentId), [currentId])
  const [openId, setOpenId] = useState(null)
  const [picked, setPicked] = useState(() => new Set())
  const open = designs.find((d) => d.id === openId)

  const toggleOpen = (id) => {
    setOpenId((o) => (o === id ? null : id))
    setPicked(new Set())
  }
  const togglePick = (sid) =>
    setPicked((p) => {
      const next = new Set(p)
      if (next.has(sid)) next.delete(sid)
      else next.add(sid)
      return next
    })
  const insert = (slides) => {
    if (!slides.length) return
    onInsert?.(slides)
    setPicked(new Set())
  }

  return (
    <div className="pn-scroll">
      {designs.length === 0 && <p className="pn-empty">Boşqa loyiha yöq.</p>}
      {designs.length > 0 && onInsert && <p className="proj-hint">Loyihani oçing yoki undagi slaydlarni şu taqdimotga qöşing.</p>}
      <div className="proj-list">
        {designs.map((d) => {
          const deck = !isKit(d) && d.slides?.length > 0
          const expanded = deck && d.id === openId
          return (
            <div key={d.id} className={`proj-item ${expanded ? 'on' : ''}`}>
              <div className="proj">
                <button type="button" className="proj-open" onClick={() => onOpen(d.id)} title="Oçiş">
                  <span className="proj-thumb">
                    <DesignThumb d={d} />
                  </span>
                  <span className="proj-meta">
                    <b>{d.name}</b>
                    <span>
                      {kindLabel(d.kind)} · {deck ? `${d.slides.length} slayd · ` : ''}
                      {timeAgo(d.updatedAt)}
                    </span>
                  </span>
                </button>
                {deck && onInsert && (
                  <button type="button" className={`proj-add ${expanded ? 'on' : ''}`} onClick={() => toggleOpen(d.id)} aria-expanded={expanded}
                    title="Slaydlarini şu taqdimotga qöşiş">
                    {expanded ? <X size={15} /> : <Plus size={15} />}
                  </button>
                )}
              </div>
              {expanded && open && (
                <div className="proj-pick">
                  <div className="proj-pick-bar">
                    <button type="button" onClick={() => setPicked(picked.size === open.slides.length ? new Set() : new Set(open.slides.map((x) => x.id)))}>
                      {picked.size === open.slides.length ? 'Tanlovni bekor qiliş' : 'Hammasini tanlaş'}
                    </button>
                    <span>{picked.size ? `${picked.size} ta tanlandi` : 'Slaydlarni tanlang'}</span>
                  </div>
                  <div className="proj-slides">
                    {open.slides.map((sl, i) => (
                      <button type="button" key={sl.id} className={`proj-slide ${picked.has(sl.id) ? 'on' : ''}`} onClick={() => togglePick(sl.id)}
                        aria-pressed={picked.has(sl.id)} title={`${i + 1}-slayd`}>
                        <Slide slide={sl} theme={deckTheme(open)} index={i} preview />
                        <span className="proj-slide-n">{i + 1}</span>
                        <span className="proj-slide-check">{picked.has(sl.id) && <Check size={12} strokeWidth={3} />}</span>
                      </button>
                    ))}
                  </div>
                  <div className="proj-pick-go">
                    <button type="button" className="btn primary" disabled={!picked.size} onClick={() => insert(open.slides.filter((x) => picked.has(x.id)))}>
                      {picked.size ? `${picked.size} ta slaydni qöşiş` : 'Qöşiş'}
                    </button>
                    <button type="button" className="btn" onClick={() => insert(open.slides)}>
                      Hammasini qöşiş
                    </button>
                  </div>
                  <p className="proj-pick-note">Joriy slayddan keyin qöşiladi va şu taqdimot dizaynini oladi.</p>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ───────── Ilovalar ───────── */
export function AppsPanel({ onOpenApp }) {
  return (
    <div className="pn-scroll">
      <div className="app-rows">
        {APPS.filter((a) => a.id !== 'muharrir').map((a) => (
          <button key={a.id} className="app-row" onClick={() => onOpenApp(a.id)}>
            <AppTile app={a} size={32} />
            <span>
              <b>{a.name}</b>
              <span>{a.desc}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
