// pdf.js, loaded once on first use (PDF editor, PDF thumbnails of files kept on the device).
//
// The legacy build, not the modern one: pdf.js 6's modern build (and its worker, which our
// polyfills.js can't reach) calls Map#getOrInsertComputed and Promise.withResolvers unguarded, so
// on any browser older than ~Chrome 145 / Safari 26 every PDF failed with «PDF ni oçib bölmadi».
// The legacy build carries its own polyfills, in the page and in the worker. The server uses it too.
let pdfjsPromise

export function loadPdfjs() {
  if (!pdfjsPromise) {
    const p = Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('./pdf.worker.js?worker&url')]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default
      return lib
    })
    // a failed load (dropped connection, a deploy in between) must not stick: «Qayta urinish» tries again
    p.catch(() => {
      if (pdfjsPromise === p) pdfjsPromise = null
    })
    pdfjsPromise = p
  }
  return pdfjsPromise
}

export const PDF_ASSETS = {
  cMapUrl: '/pdfjs/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: '/pdfjs/standard_fonts/',
  wasmUrl: '/pdfjs/wasm/', // JPEG 2000 pictures and colour profiles in scans
  iccUrl: '/pdfjs/iccs/',
}
