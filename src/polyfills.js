// Browser features newer than some of our visitors' phones (iOS before 15.4, Android webviews and
// Chrome before ~92 still come in, often through Instagram / Telegram in-app browsers). Without
// these, a module that calls one of them throws while loading and the page never draws.
// Imported first by main.jsx, so it runs before any other app code. Each is added only when missing.

const define = (obj, name, value) => {
  if (!(name in obj)) Object.defineProperty(obj, name, { value, writable: true, configurable: true, enumerable: false })
}

const g = typeof globalThis !== 'undefined' ? globalThis : window
if (typeof globalThis === 'undefined') window.globalThis = window

/** Deep copy for plain data (what the app clones: designs, settings, JSON-like objects, Dates, Maps, Sets). */
function clone(v, seen = new Map()) {
  if (v === null || typeof v !== 'object') return v
  if (seen.has(v)) return seen.get(v)
  if (v instanceof Date) return new Date(v.getTime())
  if (v instanceof RegExp) return new RegExp(v.source, v.flags)
  if (typeof Blob !== 'undefined' && v instanceof Blob) return v
  if (ArrayBuffer.isView(v)) return v.slice ? v.slice() : new v.constructor(v)
  if (v instanceof ArrayBuffer) return v.slice(0)
  if (v instanceof Map) {
    const m = new Map()
    seen.set(v, m)
    v.forEach((val, k) => m.set(clone(k, seen), clone(val, seen)))
    return m
  }
  if (v instanceof Set) {
    const s = new Set()
    seen.set(v, s)
    v.forEach((val) => s.add(clone(val, seen)))
    return s
  }
  const out = Array.isArray(v) ? [] : {}
  seen.set(v, out)
  for (const k of Object.keys(v)) out[k] = clone(v[k], seen)
  return out
}
define(g, 'structuredClone', (v) => clone(v))

function at(n) {
  const len = this.length
  let i = Math.trunc(n) || 0
  if (i < 0) i += len
  return i < 0 || i >= len ? undefined : this[i]
}
define(Array.prototype, 'at', at)
define(String.prototype, 'at', at)
for (const T of ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array']) {
  if (g[T]) define(g[T].prototype, 'at', at)
}

define(Object, 'hasOwn', (o, k) => Object.prototype.hasOwnProperty.call(o, k))

// pdf.js (the PDF editor, file thumbnails) calls it unguarded: Chrome before 119, Safari before 17.4
define(Promise, 'withResolvers', function withResolvers() {
  let resolve
  let reject
  const promise = new this((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
})

define(String.prototype, 'replaceAll', function (search, repl) {
  if (search instanceof RegExp) return this.replace(search, repl)
  return this.split(String(search)).join(typeof repl === 'function' ? repl(String(search)) : repl)
})

define(Array.prototype, 'findLast', function (fn, thisArg) {
  for (let i = this.length - 1; i >= 0; i--) if (fn.call(thisArg, this[i], i, this)) return this[i]
  return undefined
})
define(Array.prototype, 'findLastIndex', function (fn, thisArg) {
  for (let i = this.length - 1; i >= 0; i--) if (fn.call(thisArg, this[i], i, this)) return i
  return -1
})

define(Promise, 'allSettled', (list) =>
  Promise.all(Array.from(list, (p) => Promise.resolve(p).then((value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason })))),
)

define(Object, 'fromEntries', (entries) => {
  const o = {}
  for (const [k, v] of entries) o[k] = v
  return o
})

define(Array.prototype, 'flat', function (depth = 1) {
  return depth < 1 ? Array.prototype.slice.call(this) : Array.prototype.reduce.call(this, (acc, x) => acc.concat(Array.isArray(x) ? x.flat(depth - 1) : x), [])
})
define(Array.prototype, 'flatMap', function (fn, thisArg) {
  return Array.prototype.map.call(this, fn, thisArg).flat(1)
})

if (typeof g.queueMicrotask !== 'function') g.queueMicrotask = (fn) => Promise.resolve().then(fn)
if (typeof g.requestIdleCallback !== 'function') {
  g.requestIdleCallback = (fn, opts) => setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 8 }), Math.min(opts?.timeout ?? 200, 200))
  g.cancelIdleCallback = (id) => clearTimeout(id)
}

// Chrome's «Translate this page» and some extensions wrap text nodes in <font>/<span> behind React's
// back; React then removes or inserts next to a node that is no longer where it left it and the page
// crashes with «Failed to execute 'removeChild' on 'Node'» (seen in /t/err). Ignore those two moves
// instead of crashing (the widely used workaround, facebook/react#11538). Only in the page, not workers.
if (typeof Node === 'function' && Node.prototype) {
  const { removeChild, insertBefore } = Node.prototype
  Node.prototype.removeChild = function guardedRemoveChild(child) {
    if (child && child.parentNode !== this) return child
    return removeChild.call(this, child)
  }
  Node.prototype.insertBefore = function guardedInsertBefore(node, ref) {
    if (ref && ref.parentNode !== this) return node
    return insertBefore.call(this, node, ref)
  }
}
