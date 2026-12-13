// Splits the UI dictionary (src/i18n/msg/*.js, every entry carries all languages) into one
// module per language: `virtual:qalam-messages/<lang>`. The browser then downloads only the
// language it shows (plus its fallback: Uzbek, or English for a world language) instead of all of them.
import { DEFAULT_LANG, WORLD_LANGS } from '../shared/i18n.js'
import { loadDict } from './i18n-dict.mjs'

const PREFIX = 'virtual:qalam-messages/'

/** The fields translate() can read for `lang`: its own text and the first fallback it has. */
function pick(entry, lang) {
  const out = {}
  if (entry[lang] != null) out[lang] = entry[lang]
  // uz-cyrl is derived from uz; a world language falls back to English, the others to Uzbek
  const order = lang === 'uz-cyrl' ? [DEFAULT_LANG] : WORLD_LANGS.includes(lang) ? ['en', DEFAULT_LANG] : [DEFAULT_LANG, 'en']
  const f = order.find((l) => entry[l] != null)
  if (f) out[f] = entry[f]
  return out
}

/** @param {string} dir src/i18n/msg  @param {string} localesDir src/i18n/locales */
export default function i18nSplit(dir, localesDir) {
  return {
    name: 'qalam-i18n-split',
    // addWatchFile() only covers files that already exist: a new (or deleted) msg/*.js must
    // also rebuild the dictionaries, or its keys show up raw until the dev server restarts.
    configureServer(server) {
      server.watcher.add(dir)
      server.watcher.add(localesDir)
      const onChange = (file) => {
        if (!(file.startsWith(dir) && file.endsWith('.js')) && !(file.startsWith(localesDir) && file.endsWith('.json'))) return
        for (const mod of server.moduleGraph.idToModuleMap.values()) {
          if (mod.id?.startsWith(`\0${PREFIX}`)) server.moduleGraph.invalidateModule(mod)
        }
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', onChange)
      server.watcher.on('unlink', onChange)
    },
    resolveId(id) {
      if (id.startsWith(PREFIX)) return `\0${id}`
    },
    async load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return
      const lang = id.slice(PREFIX.length + 1)
      const { dict: all } = await loadDict(dir, localesDir, {
        fresh: true,
        onFile: (f) => this.addWatchFile(f),
        onDuplicate: (key, area) => this.warn(`duplicate key "${key}" in ${area}.js`),
      })
      const dict = {}
      for (const [key, entry] of Object.entries(all)) dict[key] = pick(entry, lang)
      return `export default ${JSON.stringify(dict)}`
    },
    // The app renders only after its texts are in, and main.js asks for them only once it runs:
    // HTML → main.js → texts was two downloads in a row before the first screen. A tiny script in
    // <head> picks the language the way src/i18n/index.js does and starts the texts' download at once.
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle || !html.includes('<div id="root">')) return html
        const files = {}
        for (const chunk of Object.values(ctx.bundle)) {
          const id = chunk.type === 'chunk' ? chunk.facadeModuleId : null
          if (id?.startsWith(`\0${PREFIX}`)) files[id.slice(PREFIX.length + 1)] = `/${chunk.fileName}`
        }
        if (!files[DEFAULT_LANG]) return html
        const script = `(function(m){try{var l=new URLSearchParams(location.search).get('lang');if(!m[l]){l=null;try{l=localStorage.getItem('qalam.lang')}catch(e){}}if(!m[l]){l='${DEFAULT_LANG}';if(!/bot\\b|bot\\/|crawler|spider|slurp|lighthouse|facebookexternalhit|embedly|preview/i.test(navigator.userAgent||'')){var a=navigator.languages||[navigator.language],x={kz:'kk',kg:'ky',ua:'uk','in':'id'};for(var i=0;i<a.length;i++){var t=String(a[i]||'').toLowerCase(),b=t.split('-')[0];if(m[t]){l=t;break}if(t.indexOf('uz-cyrl')===0){l='uz-cyrl';break}if(m[b]){l=b;break}if(x[b]){l=x[b];break}}}}var e=document.createElement('link');e.rel='modulepreload';e.crossOrigin='';e.href=m[l];document.head.appendChild(e)}catch(e){}})(${JSON.stringify(files)})`
        return [{ tag: 'script', children: script, injectTo: 'head-prepend' }]
      },
    },
  }
}
