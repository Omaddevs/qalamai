// Alifbo Word files: converting and editing change only the text — the template (runs, styles, other files) stays.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'

globalThis.DOMParser = DOMParser
globalThis.XMLSerializer = XMLSerializer

const { readDocx, convertDocx } = await import('../src/lib/alifboDocx.js')
const M = await import('../src/lib/docxModel.js')

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const doc = (body) => `${DECL}\r\n<w:document xmlns:w="${W}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`
const B = '<w:rPr><w:b/></w:rPr>'

function docxFile(body, extra = {}) {
  const files = {
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(doc(body)),
    'word/styles.xml': strToU8(`${DECL}<w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:styleId="Heading1"><w:next w:val="Normal"/></w:style></w:styles>`),
    'word/media/image1.png': new Uint8Array([1, 2, 3, 4]),
    ...extra,
  }
  const bytes = zipSync(files)
  return new File([bytes], 'Hujjat.docx')
}
const docXml = async (blob) => strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))['word/document.xml'])
const texts = (xml) => [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1])

test('a word split across runs keeps each part in its own run (bold stays bold)', async () => {
  // "Tosh" bold + "kent" plain; "S" + "hahar" split inside the digraph
  const f = docxFile(`<w:p><w:r>${B}<w:t>Tosh</w:t></w:r><w:r><w:t>kent</w:t></w:r><w:r><w:t xml:space="preserve"> s</w:t></w:r><w:r>${B}<w:t>hahar</w:t></w:r></w:p>`)
  const d = await readDocx(f)
  const r = await convertDocx(d, 'old', 'cyr', 'Kirill')
  assert.deepEqual(texts(await docXml(r.blob)), ['Тош', 'кент', ' ', 'шаҳар'])
  const n = await convertDocx(d, 'old', 'new', 'Yangi lotin')
  assert.deepEqual(texts(await docXml(n.blob)), ['Toş', 'kent', ' ', 'şahar'])
  assert.equal(n.words, 2)
})

test('nothing to convert gives the original file back, same name and bytes', async () => {
  const f = docxFile('<w:p><w:r><w:t>Тошкент</w:t></w:r></w:p>')
  const d = await readDocx(f)
  const r = await convertDocx(d, 'cyr', 'cyr', 'Kirill')
  assert.equal(r.fileName, 'Hujjat.docx')
  assert.deepEqual(new Uint8Array(await r.blob.arrayBuffer()), new Uint8Array(await f.arrayBuffer()))
})

test('a run with only an ascii font gets the same hAnsi font, so new letters keep the font', async () => {
  const f = docxFile('<w:p><w:r><w:rPr><w:rFonts w:ascii="Arial"/></w:rPr><w:t>shahar</w:t></w:r></w:p>')
  const xml = await docXml((await convertDocx(await readDocx(f), 'old', 'new', 'x')).blob)
  assert.match(xml, /w:hAnsi="Arial"/)
  assert.ok(xml.startsWith(DECL))
})

const parse = (body) => new DOMParser().parseFromString(doc(body), 'application/xml')
const paras = (dom) => Array.from(dom.getElementsByTagNameNS(W, 'p'))
const text = (p) => M.paraText(M.inlineItems(p))

test('Enter inside a bold run: both halves keep the run and paragraph formatting', () => {
  const dom = parse(`<w:p w14:paraId="AB"><w:pPr><w:jc w:val="center"/></w:pPr><w:r>${B}<w:t>Salom dunyo</w:t></w:r><w:r><w:t>!</w:t></w:r></w:p>`)
  const [p] = paras(dom)
  const p2 = M.splitParagraph(p, 5)
  assert.equal(text(p), 'Salom')
  assert.equal(text(p2), ' dunyo!')
  const xml = new XMLSerializer().serializeToString(dom)
  assert.equal((xml.match(/<w:jc w:val="center"\/>/g) || []).length, 2)
  assert.equal((xml.match(/<w:b\/>/g) || []).length, 2)
  assert.equal((xml.match(/paraId/g) || []).length, 1)
  assert.equal(M.mergeParagraphs(p, p2), 5)
  assert.equal(text(paras(dom)[0]), 'Salom dunyo!')
  assert.equal(paras(dom).length, 1)
})

test('Enter at the end of a heading starts the style’s next one; a section break moves to the new paragraph', () => {
  const dom = parse('<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:sectPr/></w:pPr><w:r><w:t>Kirish</w:t></w:r></w:p>')
  const [p] = paras(dom)
  const p2 = M.splitParagraph(p, 6, { nextStyle: (id) => (id === 'Heading1' ? 'Normal' : null) })
  assert.equal(M.wAttr(M.wChild(M.wChild(p2, 'pPr'), 'pStyle')), 'Normal')
  assert.equal(M.wChild(M.wChild(p, 'pPr'), 'sectPr'), null)
  assert.ok(M.wChild(M.wChild(p2, 'pPr'), 'sectPr'))
  assert.equal(text(p2), '')
})

test('edits go back into their own <w:t>; typing in an empty paragraph makes a run like its mark', () => {
  const dom = parse(`<w:p><w:r>${B}<w:t>A</w:t></w:r><w:r><w:tab/><w:t>B</w:t></w:r></w:p><w:p><w:pPr><w:rPr><w:sz w:val="28"/></w:rPr></w:pPr></w:p>`)
  const [p, empty] = paras(dom)
  const items = M.inlineItems(p)
  assert.deepEqual(items.map((i) => i.kind), ['t', 'tab', 't'])
  const res = M.applyParagraph(p, { texts: new Map([[items[0].node, 'Aa '], [items[2].node, 'Bb']]), removed: [items[1].node] })
  assert.deepEqual(res, { changed: true, structural: true })
  assert.deepEqual(M.inlineItems(p).map((i) => i.kind), ['t', 't'])
  assert.equal(items[0].node.getAttribute('xml:space'), 'preserve')
  M.applyParagraph(empty, { texts: new Map(), inserts: [{ text: 'Yangi', after: null }] })
  const xml = new XMLSerializer().serializeToString(empty)
  assert.match(xml, /<w:r><w:rPr><w:sz w:val="28"\/><\/w:rPr><w:t>Yangi<\/w:t><\/w:r>/)
})

test('Enter at the end of bold text: the new paragraph has an empty bold run to type into', () => {
  const dom = parse(`<w:p><w:r>${B}<w:t>Qalin</w:t></w:r></w:p>`)
  const [p] = paras(dom)
  const p2 = M.splitParagraph(p, 5)
  const items = M.inlineItems(p2)
  assert.equal(items.length, 1)
  assert.equal(items[0].node.textContent, '')
  assert.ok(M.wChild(M.wChild(items[0].run, 'rPr'), 'b'))
})

test('text typed right before a picture becomes a run before it, in that run’s formatting', () => {
  const dom = parse(`<w:p><w:r>${B}<w:drawing/></w:r><w:r><w:t>keyin</w:t></w:r></w:p>`)
  const [p] = paras(dom)
  const [img] = M.inlineItems(p)
  M.applyParagraph(p, { texts: new Map(), inserts: [{ text: 'Rasm: ', before: img.node }] })
  assert.equal(M.paraText(M.inlineItems(p)), 'Rasm: \uFFFCkeyin')
  assert.ok(M.wChild(M.wChild(M.inlineItems(p)[0].run, 'rPr'), 'b'))
})

test('hidden runs and field codes are not shown; an empty last paragraph is kept', () => {
  const dom = parse('<w:p><w:r><w:rPr><w:vanish/></w:rPr><w:t>yashirin</w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>3</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p><w:p/>')
  const [p, last] = paras(dom)
  const hidden = (r) => !!M.wChild(M.wChild(r, 'rPr'), 'vanish')
  assert.equal(M.paraText(M.inlineItems(p, hidden)), '3')
  assert.equal(M.removeEmptyParagraph(last), false)
})

test('saving an edited model changes only document.xml; pictures and styles stay byte for byte', async () => {
  const f = docxFile(`<w:p><w:r>${B}<w:t>Eski matn</w:t></w:r></w:p>`)
  const bytes = new Uint8Array(await f.arrayBuffer())
  const model = await M.openDocx(bytes)
  const [p] = paras(model.parts['word/document.xml'].dom)
  const [item] = M.inlineItems(p)
  M.applyParagraph(p, { texts: new Map([[item.node, 'Yangi matn']]) })
  const out = unzipSync(new Uint8Array(await (await M.saveDocx(model)).arrayBuffer()))
  const src = unzipSync(bytes)
  assert.deepEqual(out['word/media/image1.png'], src['word/media/image1.png'])
  assert.deepEqual(out['word/styles.xml'], src['word/styles.xml'])
  const xml = strFromU8(out['word/document.xml'])
  assert.ok(xml.startsWith(DECL))
  assert.match(xml, /<w:r><w:rPr><w:b\/><\/w:rPr><w:t>Yangi matn<\/w:t><\/w:r>/)
  assert.match(xml, /<w:pgSz w:w="11906" w:h="16838"\/>/)
})

test('text boxes: the Fallback copy follows the edited Choice', () => {
  const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
  const box = (s) => `<w:txbxContent><w:p><w:r><w:t>${s}</w:t></w:r></w:p></w:txbxContent>`
  const dom = new DOMParser().parseFromString(`<w:document xmlns:w="${W}" xmlns:mc="${MC}"><w:body><w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${box('eski')}</w:drawing></mc:Choice><mc:Fallback><w:pict>${box('eski')}</w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p></w:body></w:document>`, 'application/xml')
  const outer = paras(dom)[0]
  const items = M.inlineItems(outer)
  assert.deepEqual(items.map((i) => i.kind), ['box'])
  const inner = M.inlineItems(paras(items[0].content)[0])
  M.setText(inner[0].node, 'yangi')
  M.refreshFallbacks(dom)
  const all = Array.from(dom.getElementsByTagNameNS(W, 't')).map((t) => t.textContent)
  assert.deepEqual(all, ['yangi', 'yangi'])
})
