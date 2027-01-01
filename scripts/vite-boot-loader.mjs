// Puts src/boot/loader.js (the opening animation), minified, into index.html in place of <!-- %LOADER% -->.
import { readFileSync } from 'node:fs'
import { transform } from 'esbuild'

const FILE = new URL('../src/boot/loader.js', import.meta.url)

export default function bootLoader() {
  return {
    name: 'qalam-boot-loader',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        if (!html.includes('<!-- %LOADER% -->')) return html
        // an iife keeps its names out of the page; the function's source also goes to a worker, hence es2015
        const { code } = await transform(`(function(){${readFileSync(FILE, 'utf8')}})()`, { minify: true, target: 'es2015', charset: 'utf8' })
        return html.replace('<!-- %LOADER% -->', () => `<script>${code.trim().replace(/<\//g, '<\\/')}</script>`)
      },
    },
  }
}
