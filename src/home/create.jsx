// Shared "what can be created" list + its tile.
import {
  PresentationChart, FileText, GraduationCap, ChalkboardTeacher, Briefcase, ChartLineUp, Confetti, Palette, NotePencil, Certificate, Flask, Newspaper, Books,
} from '@phosphor-icons/react'
import { COLORS } from '../data.js'
import { t } from '../i18n/index.js'
import { kindLabel } from '../i18n/kinds.js'
import artPrezentatsiya from '../assets/kinds/prezentatsiya.svg'
import artReferat from '../assets/kinds/referat.svg'
import artMustaqil from '../assets/kinds/mustaqil-ish.svg'
import artKurs from '../assets/kinds/kurs-ishi.svg'
import artDiplom from '../assets/kinds/diplom-ishi.svg'
import artDissertatsiya from '../assets/kinds/dissertatsiya.svg'
import artMaqola from '../assets/kinds/maqola.svg'
import artDars from '../assets/kinds/dars-ishlanma.svg'
import artQollanma from '../assets/kinds/oquv-qollanma.svg'
import artBiznes from '../assets/kinds/biznes-reja.svg'
import artHisobot from '../assets/kinds/hisobot.svg'
import artTaklifnoma from '../assets/kinds/taklifnoma.svg'
import artPortfolio from '../assets/kinds/portfolio.svg'
import artKoproq from '../assets/kinds/koproq.svg'
import artAlifbo from '../assets/kinds/alifbo.png'
import artPdf from '../assets/kinds/pdf.png'
import artTarjima from '../assets/kinds/tarjima.png'
import artOriginallik from '../assets/kinds/originallik.png'
import artLogo from '../assets/kinds/logo.png'
import artBio from '../assets/kinds/bio.png'
import artCv from '../assets/kinds/cv.png'

// The illustrated 3D icons of the create types (lime · lavender · ink, like the brand).
export const ART = { taklifnoma: artTaklifnoma, koproq: artKoproq, logo: artLogo, bio: artBio, cv: artCv }
// the same set for the tool tiles, by app id
export const TOOL_ART = { alifbo: artAlifbo, pdf: artPdf, tarjima: artTarjima, plagiat: artOriginallik }

// templateId/alt: the type's own slide templates (presentation, report, portfolio). The A4 types
// (referat, kurs işi …) have their document designs in src/docStyles.js instead.
export const CREATE = [
  { id: 'Prezentatsiya', img: artPrezentatsiya, icon: PresentationChart, color: 'purple', templateId: 'pitch', alt: 'brand', kind: 'Taqdimot' },
  { id: 'Referat', img: artReferat, icon: FileText, color: 'sky', templateId: null, alt: null, kind: 'Referat' },
  { id: 'Mustaqil iş', img: artMustaqil, icon: NotePencil, color: 'blue', templateId: null, alt: null, kind: 'Mustaqil iş' }, // i18n-ignore (type id)
  { id: 'Kurs işi', img: artKurs, icon: GraduationCap, color: 'indigo', templateId: null, alt: null, kind: 'Kurs işi' },
  { id: 'Diplom işi', img: artDiplom, icon: Certificate, color: 'purple', templateId: null, alt: null, kind: 'Diplom işi' }, // i18n-ignore (type id)
  { id: 'Dissertatsiya', img: artDissertatsiya, icon: Flask, color: 'amber', templateId: null, alt: null, kind: 'Dissertatsiya' },
  { id: 'Maqola', img: artMaqola, icon: Newspaper, color: 'green', templateId: null, alt: null, kind: 'Maqola' },
  { id: 'Dars işlanma', img: artDars, icon: ChalkboardTeacher, color: 'emerald', templateId: null, alt: null, kind: 'Dars' },
  { id: 'Öquv qöllanma', img: artQollanma, icon: Books, color: 'teal', templateId: null, alt: null, kind: 'Öquv qöllanma' }, // i18n-ignore (type id)
  { id: 'Biznes reja', img: artBiznes, icon: Briefcase, color: 'teal', templateId: null, alt: null, kind: 'Biznes reja' },
  { id: 'Hisobot', img: artHisobot, icon: ChartLineUp, color: 'orange', templateId: 'executive', alt: 'borealis', kind: 'Hisobot' },
  { id: 'Taklifnoma', img: artTaklifnoma, icon: Confetti, color: 'pink', templateId: null, alt: null, kind: 'Taklifnoma' },
  { id: 'Portfolio', img: artPortfolio, icon: Palette, color: 'red', templateId: 'editorial', alt: 'noir', kind: 'Portfolio' },
  // `id` is the stable type id (ACTION_BY_TYPE, blueprints); `label` follows the interface language.
].map((c) => ({ ...c, get label() { return kindLabel(c.id) } }))

export const KIND_COLOR = {
  Taqdimot: '#9a6af5', Referat: '#3d9ff0', 'Kurs işi': '#6474ec', 'Mustaqil iş': '#3b82f6', 'Diplom işi': '#7c3aed', Dissertatsiya: '#d97706', Maqola: '#16a34a', Dars: '#2bb069', 'Öquv qöllanma': '#0d9488', // i18n-ignore (type id)
  'Biznes reja': '#12b398',
  'Biznes taqdimot': '#12b398', Hisobot: '#f26b4b', Taklifnoma: '#e8456f', Portfolio: '#e5484d',
  Logo: '#f59e0b', 'Link in Bio': '#14b8a6', Rezyume: '#2563eb',
}

export function CatTile({ icon: Icon, color, img }) {
  if (img) {
    return (
      <span className="hm-cat-tile art">
        <img src={img} alt="" draggable="false" />
      </span>
    )
  }
  const c = COLORS[color]
  return (
    <span className="hm-cat-tile" style={{ background: c.to, '--from': c.from, '--to': c.to }}>
      <Icon size={28} weight="duotone" color="#fff" />
    </span>
  )
}

/** Dropdown body listing every creatable type. */
export function CreateMenu({ onCreate, close }) {
  return (
    <>
      <div className="pop-label">{t('design.newDesign')}</div>
      {CREATE.map((c) => (
        <button key={c.id} className="menu-item hm-create-item" onClick={() => { close(); onCreate({ templateId: c.templateId, kind: c.kind, blank: true, type: c.id }) }}>
          <span className="hm-create-row">
            <CatTile icon={c.icon} color={c.color} img={c.img} />
            {c.label}
          </span>
        </button>
      ))}
    </>
  )
}
