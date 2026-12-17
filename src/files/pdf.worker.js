// pdf.js's parser worker, started by the PDF editor and file thumbnails (src/files/pdfjs.js).
// Our polyfills come first: pdf.js calls Promise.withResolvers unguarded, also in this worker, where
// the page's polyfills.js doesn't reach. Bundled by Vite (not copied as is), so it is also lowered
// to the build target: the raw file has class static blocks that Safari before 16.4 can't parse.
import '../polyfills.js'
import 'pdfjs-dist/legacy/build/pdf.worker.mjs'
