// Syntax colours for the Vista previa: a small line tokenizer, pure (no DOM,
// no node:*), used by the frame to paint and by the worker to compute the
// state a window of lines starts in.
//
// Each line gives [start, end) ranges (UTF-16 units) with one TextMate scope
// (keyword.control, string.quoted, entity.name.function...), which the theme's
// tokenColors turn into colours (themeColors in the worker). Text without a
// range takes the editor's foreground. Lines are tokenized in order with a
// state between them (open comments, triple-quoted and template strings,
// `def f(` parameters, JSX elements, CSS blocks, <script>/<style>), serialised
// as a string: '' is the state at the start of a file.
//
// Approximate by design: no grammar, a few patterns per language, as fast as a
// scan of the characters. Languages: Python, HTML with Django/Jinja tags
// ({% %}, {{ }}, {# #}, {% comment %}) and <script>/<style>, JavaScript and
// TypeScript (JSX in .js/.jsx/.tsx), CSS/SCSS, JSON; anything else is plain.

export type Lang = 'python' | 'html' | 'js' | 'jsx' | 'ts' | 'tsx' | 'css' | 'scss' | 'json' | 'plain'

export type Token = { start: number; end: number; scope: string }

/** Every scope the tokenizer emits (the worker resolves a style for each). */
const S = {
  comment: 'comment.line',
  blockComment: 'comment.block',
  string: 'string.quoted',
  docstring: 'string.quoted.docstring',
  unquoted: 'string.unquoted',
  template: 'string.template',
  regexp: 'string.regexp',
  number: 'constant.numeric',
  constant: 'constant.language',
  color: 'constant.other.color',
  entity: 'constant.character.entity',
  keyword: 'keyword.control',
  importKeyword: 'keyword.control.import',
  exportKeyword: 'keyword.control.export',
  asKeyword: 'keyword.control.as',
  atRule: 'keyword.control.at-rule',
  logical: 'keyword.operator.logical',
  newOperator: 'keyword.operator.new',
  expression: 'keyword.operator.expression',
  important: 'keyword.other.important',
  unit: 'keyword.other.unit',
  storage: 'storage.type',
  functionStorage: 'storage.type.function',
  classStorage: 'storage.type.class',
  modifier: 'storage.modifier',
  asyncModifier: 'storage.modifier.async',
  functionName: 'entity.name.function',
  decorator: 'entity.name.function.decorator',
  className: 'entity.name.type.class',
  typeName: 'entity.name.type',
  tag: 'entity.name.tag',
  component: 'support.class.component',
  attribute: 'entity.other.attribute-name',
  cssClass: 'entity.other.attribute-name.class',
  cssId: 'entity.other.attribute-name.id',
  pseudoClass: 'entity.other.attribute-name.pseudo-class',
  pseudoElement: 'entity.other.attribute-name.pseudo-element',
  parentSelector: 'entity.other.attribute-name.parent-selector',
  parameter: 'variable.parameter',
  pyParameter: 'variable.parameter.function',
  self: 'variable.language.special.self',
  cls: 'variable.language.special.cls',
  language: 'variable.language',
  variable: 'variable.other.readwrite',
  property: 'variable.other.property',
  constantName: 'variable.other.constant',
  scssVariable: 'variable.scss',
  cssVariable: 'variable.css',
  builtin: 'support.function.builtin',
  supportFunction: 'support.function',
  supportType: 'support.type',
  primitive: 'support.type.primitive',
  propertyName: 'support.type.property-name',
  propertyValue: 'support.constant.property-value',
  tagPunctuation: 'punctuation.definition.tag',
  embedded: 'punctuation.section.embedded',
  templateExpression: 'punctuation.definition.template-expression'
} as const

export const SCOPES: readonly string[] = Object.values(S)

/** The language of a file by its name (Django templates are html). */
export function languageOf(path: string): Lang {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : ''
  switch (ext) {
    case 'py': case 'pyi': case 'pyw': return 'python'
    case 'html': case 'htm': case 'djhtml': case 'jinja': case 'jinja2': case 'j2': case 'xhtml':
    case 'vue': case 'svelte': case 'xml': case 'svg': return 'html'
    case 'js': case 'mjs': case 'cjs': return 'js'
    case 'jsx': return 'jsx'
    case 'ts': case 'mts': case 'cts': return 'ts'
    case 'tsx': return 'tsx'
    case 'css': return 'css'
    case 'scss': case 'less': return 'scss'
    case 'json': case 'jsonc': case 'json5': case 'webmanifest': return 'json'
    default: return 'plain'
  }
}

/**
 * Tokenizes lines in order, starting in `state` (the `state` an earlier call
 * returned for the line before; '' or none at the start of a file).
 */
export function highlightLines(lang: Lang, lines: readonly string[], state = ''): { tokens: Token[][]; state: string } {
  const tokenizer = TOKENIZERS[lang]
  let st: any
  try {
    st = state ? JSON.parse(state) : tokenizer.initial()
  } catch {
    st = tokenizer.initial()
  }
  const tokens: Token[][] = []
  for (const text of lines) {
    const out: Token[] = []
    tokenizer.line(text, st, out)
    tokens.push(out)
  }
  const end = JSON.stringify(st)
  return { tokens, state: end === JSON.stringify(tokenizer.initial()) ? '' : end }
}

type Tokenizer = { initial: () => object; line: (text: string, st: any, out: Token[]) => void }

function push(out: Token[], start: number, end: number, scope: string): void {
  if (end > start) out.push({ start, end, scope })
}

const IDENT = /[\p{L}_$][\p{L}\p{N}_$]*/uy
const PY_IDENT = /[\p{L}_][\p{L}\p{N}_]*/uy
const SPACE = /\s/

function matchAt(re: RegExp, text: string, i: number): string | null {
  re.lastIndex = i
  const m = re.exec(text)
  return m ? m[0] : null
}

/** The next non-space character at or after i (or ''). */
function nextChar(text: string, i: number, to = text.length): string {
  while (i < to && (text[i] === ' ' || text[i] === '\t')) i++
  return i < to ? text[i] : ''
}

/** Index just after the closing `quote` of a string opened before `from`, or -1. */
function closeQuote(text: string, from: number, to: number, quote: string): number {
  for (let i = from; i < to; i++) {
    const c = text[i]
    if (c === '\\') i++
    else if (text.startsWith(quote, i)) return i + quote.length
  }
  return -1
}

function wordSet(words: string): Set<string> {
  return new Set(words.split(' '))
}

// --- Python -----------------------------------------------------------------

const PY_CONTROL = wordSet('if elif else for while break continue return try except finally raise with as pass yield await assert del global nonlocal async')
const PY_LOGICAL = wordSet('and or not in is')
const PY_CONSTANTS = wordSet('True False None NotImplemented Ellipsis __debug__')
const PY_TYPES = wordSet('int str float bool list dict set tuple bytes object type frozenset complex bytearray')
const PY_BUILTINS = wordSet(
  'print len range open isinstance issubclass super enumerate zip map filter sorted reversed min max sum abs any all ' +
    'getattr setattr hasattr delattr iter next repr round format id hash input vars dir callable globals locals ' +
    'staticmethod classmethod property exec eval compile divmod pow ord chr hex oct bin ascii'
)
const PY_NUMBER = /(?:0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)[jJlL]?/y
const PY_STRING_PREFIX = /^[rRbBuUfF]{1,2}$/

type PyState = {
  /** Open triple-quoted string: its quotes and scope. */
  str: { q: string; scope: string } | null
  /** Bracket depth inside `def f(...)` (0: not in parameters). */
  params: number
  /** The next name in the parameters is one. */
  paramStart: boolean
  /** A `def name` waits for its `(`. */
  def: boolean
}

function pythonLine(text: string, st: PyState, out: Token[]): void {
  const n = text.length
  let i = 0
  let prevWord = ''
  if (st.str) {
    const end = closeQuote(text, 0, n, st.str.q)
    push(out, 0, end < 0 ? n : end, st.str.scope)
    if (end < 0) return
    st.str = null
    i = end
  }
  while (i < n) {
    const c = text[i]
    if (c === ' ' || c === '\t') { i++; continue }
    if (c === '#') { push(out, i, n, S.comment); return }
    if (c === '"' || c === "'") { i = pythonString(text, i, i, st, out); continue }
    if ((c >= '0' && c <= '9') || (c === '.' && text[i + 1] >= '0' && text[i + 1] <= '9')) {
      const m = matchAt(PY_NUMBER, text, i)!
      push(out, i, i + m.length, S.number)
      i += m.length
      prevWord = ''
      continue
    }
    if (c === '@' && text.slice(0, i).trim() === '') {
      const m = matchAt(/@[\p{L}\p{N}_.]*/uy, text, i)!
      push(out, i, i + m.length, S.decorator)
      i += m.length
      continue
    }
    const word = matchAt(PY_IDENT, text, i)
    if (word) {
      const end = i + word.length
      const q = text[end]
      if ((q === '"' || q === "'") && PY_STRING_PREFIX.test(word)) { i = pythonString(text, i, end, st, out); continue }
      const scope = pythonWord(word, prevWord, text, end, st)
      if (scope) push(out, i, end, scope)
      prevWord = word
      i = end
      continue
    }
    if (st.params > 0) {
      if (c === '(' || c === '[' || c === '{') st.params++
      else if (c === ')' || c === ']' || c === '}') st.params--
      else if (c === ',' && st.params === 1) st.paramStart = true
      else if (c !== '*') st.paramStart = false
      if (st.params === 0) st.paramStart = false
    } else if (c === '(' && st.def) {
      st.params = 1
      st.paramStart = true
    }
    if (c !== ' ') st.def = false
    prevWord = ''
    i++
  }
}

function pythonWord(word: string, prevWord: string, text: string, end: number, st: PyState): string | null {
  if (st.params > 0 && st.paramStart) {
    st.paramStart = false
    if (word === 'self') return S.self
    if (word === 'cls') return S.cls
    return S.pyParameter
  }
  if (prevWord === 'def') { st.def = true; return S.functionName }
  if (prevWord === 'class') return S.className
  if (word === 'def' || word === 'lambda') return S.functionStorage
  if (word === 'class') return S.classStorage
  if (word === 'import' || word === 'from') return S.importKeyword
  if (PY_CONTROL.has(word)) return S.keyword
  if (PY_LOGICAL.has(word)) return S.logical
  if (PY_CONSTANTS.has(word)) return S.constant
  if (word === 'self') return S.self
  if (word === 'cls') return S.cls
  if (PY_TYPES.has(word)) return S.supportType
  if (PY_BUILTINS.has(word)) return S.builtin
  const first = word[0]
  if (first >= 'A' && first <= 'Z') return word.length > 1 && word === word.toUpperCase() ? S.constantName : S.className
  if (nextChar(text, end) === '(') return S.functionName
  return null
}

/** A string starting at `start` (prefix included) whose quotes start at `q`; returns where scanning goes on. */
function pythonString(text: string, start: number, q: number, st: PyState, out: Token[]): number {
  const n = text.length
  const quote = text[q]
  const triple = text.startsWith(quote.repeat(3), q)
  if (triple) {
    const quotes = quote.repeat(3)
    const scope = text.slice(0, start).trim() === '' ? S.docstring : S.string
    const end = closeQuote(text, q + 3, n, quotes)
    push(out, start, end < 0 ? n : end, scope)
    if (end < 0) { st.str = { q: quotes, scope }; return n }
    return end
  }
  const end = closeQuote(text, q + 1, n, quote)
  push(out, start, end < 0 ? n : end, S.string)
  return end < 0 ? n : end
}

// --- JavaScript / TypeScript (JSX) -------------------------------------------

const JS_CONTROL = wordSet('if else for while do switch case default break continue return throw try catch finally await yield with debugger')
const JS_STORAGE = wordSet('const let var enum interface')
const JS_CONTEXTUAL_STORAGE = wordSet('type namespace module declare')
const JS_MODIFIERS = wordSet('static public private protected readonly abstract extends implements override')
const JS_EXPRESSION = wordSet('typeof instanceof in of delete keyof infer satisfies')
const JS_CONSTANTS = wordSet('true false null undefined NaN Infinity')
const TS_PRIMITIVES = wordSet('string number boolean any unknown never object symbol bigint void')
const JS_TYPE_AFTER = wordSet('new extends implements interface type enum')
const JS_NUMBER = /0[xX][\da-fA-F_]+n?|0[bB][01_]+n?|0[oO][0-7_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?n?/y
const JSX_NAME = /[\p{L}_$][\p{L}\p{N}_$.:-]*/uy
const JSX_ATTRIBUTE = /[\p{L}_$][\p{L}\p{N}_$:-]*/uy

/**
 * A nesting level: c block comment, t template string, e `${}` of a template,
 * S quoted string cut by a Django tag (only inside a line), A attributes of a
 * JSX tag, J children of a JSX element, x `{}` inside JSX. `d` counts braces.
 */
type JsFrame = { k: 'c' | 't' | 'e' | 'S' | 'A' | 'J' | 'x'; d: number; q?: string }

type JsState = {
  stack: JsFrame[]
  /** The last token was a value (a `/` divides, a `<` compares). */
  value: boolean
  /** Bracket depth inside `function f(...)`. */
  params: number
  paramStart: boolean
  /** `function` (and its name) waits for its `(`. */
  fn: boolean
  prevWord: string
}

function jsInitial(): JsState {
  return { stack: [], value: false, params: 0, paramStart: false, fn: false, prevWord: '' }
}

type JsOptions = { jsx: boolean; ts: boolean }

function jsLine(options: JsOptions) {
  return (text: string, st: JsState, out: Token[]): void => {
    jsScan(text, 0, text.length, st, out, options)
    jsLineEnd(st)
  }
}

function jsLineEnd(st: JsState): void {
  while (st.stack.length && st.stack[st.stack.length - 1].k === 'S') st.stack.pop()
}

/** Tokenizes text[from, to) as JavaScript, going on from `st`. */
function jsScan(text: string, from: number, to: number, st: JsState, out: Token[], o: JsOptions): void {
  let i = from
  while (i < to) {
    const top = st.stack[st.stack.length - 1]
    const c = text[i]
    if (top?.k === 'c') {
      const end = text.indexOf('*/', i)
      const stop = end < 0 || end + 2 > to ? to : end + 2
      push(out, i, stop, S.blockComment)
      if (stop === end + 2) st.stack.pop()
      i = stop
      continue
    }
    if (top?.k === 'S') {
      const end = closeQuote(text, i, to, top.q!)
      push(out, i, end < 0 ? to : end, S.string)
      if (end < 0) return
      st.stack.pop()
      st.value = true
      i = end
      continue
    }
    if (top?.k === 't') { i = templatePart(text, i, i, to, st, out); continue }
    if (top?.k === 'A') { i = jsxAttributes(text, i, to, st, out); continue }
    if (top?.k === 'J') {
      if (c === '{') { st.stack.push({ k: 'x', d: 0 }); i++; continue }
      if (c === '<') { i = jsxTag(text, i, to, st, out); continue }
      i++
      continue
    }
    // Code (top level, `${}` or JSX `{}`).
    if (c === ' ' || c === '\t') { i++; continue }
    if (c === '/' && text[i + 1] === '/') { push(out, i, to, S.comment); return }
    if (c === '/' && text[i + 1] === '*') {
      st.stack.push({ k: 'c', d: 0 })
      const end = text.indexOf('*/', i + 2)
      const stop = end < 0 || end + 2 > to ? to : end + 2
      push(out, i, stop, S.blockComment)
      if (stop === end + 2) st.stack.pop()
      i = stop
      continue
    }
    if (c === '"' || c === "'") {
      const end = closeQuote(text, i + 1, to, c)
      push(out, i, end < 0 ? to : end, S.string)
      if (end < 0) { st.stack.push({ k: 'S', d: 0, q: c }); return }
      st.value = true
      i = end
      continue
    }
    if (c === '`') { st.stack.push({ k: 't', d: 0 }); i = templatePart(text, i, i + 1, to, st, out); continue }
    if (c === '/' && !st.value) {
      const end = regexEnd(text, i, to)
      if (end > 0) { push(out, i, end, S.regexp); st.value = true; i = end; continue }
    }
    if ((c >= '0' && c <= '9') || (c === '.' && text[i + 1] >= '0' && text[i + 1] <= '9')) {
      const m = matchAt(JS_NUMBER, text, i)!
      push(out, i, i + m.length, S.number)
      st.value = true
      i += m.length
      continue
    }
    if (c === '<' && o.jsx && !st.value && /[\p{L}_$>]/u.test(text[i + 1] ?? '')) { i = jsxTag(text, i, to, st, out); continue }
    if (c === '@') {
      const m = matchAt(/@[\p{L}\p{N}_$.]*/uy, text, i)!
      push(out, i, i + m.length, S.decorator)
      i += m.length
      continue
    }
    const word = matchAt(IDENT, text, i)
    if (word) {
      const end = i + word.length
      const scope = jsWord(word, text, i, end, st, o)
      if (scope) push(out, i, end, scope)
      i = end
      continue
    }
    if (c === '}' && top?.k === 'e' && top.d === 0) push(out, i, i + 1, S.templateExpression)
    jsPunctuation(c, st)
    i++
  }
}

function jsPunctuation(c: string, st: JsState): void {
  const top = st.stack[st.stack.length - 1]
  if (st.params > 0) {
    if (c === '(' || c === '[' || c === '{') st.params++
    else if (c === ')' || c === ']' || c === '}') st.params--
    else if (c === ',' && st.params === 1) st.paramStart = true
    else if (c !== '.') st.paramStart = false
    if (st.params === 0) st.paramStart = false
  } else if (c === '(' && st.fn) {
    st.params = 1
    st.paramStart = true
  }
  st.fn = false
  st.prevWord = ''
  if ((top?.k === 'e' || top?.k === 'x') && (c === '{' || c === '}')) {
    if (c === '{') top.d++
    else if (top.d > 0) top.d--
    else {
      st.stack.pop()
      st.value = true
      return
    }
  }
  st.value = c === ')' || c === ']' || c === '}'
}

function jsWord(word: string, text: string, start: number, end: number, st: JsState, o: JsOptions): string | null {
  const prevWord = st.prevWord
  st.prevWord = word
  st.value = true
  let before = start - 1
  while (before >= 0 && (text[before] === ' ' || text[before] === '\t')) before--
  if (text[before] === '.') return nextChar(text, end) === '(' ? S.functionName : S.property
  const keyword = jsKeyword(word, text, end, o)
  if (keyword) {
    st.value = keyword === S.constant || keyword === S.language || keyword === S.primitive
    if (word === 'function') st.fn = true
    return keyword
  }
  if (st.params > 0 && st.paramStart) {
    st.paramStart = false
    return S.parameter
  }
  if (prevWord === 'function') return S.functionName
  if (prevWord === 'class') return S.className
  if (JS_TYPE_AFTER.has(prevWord)) return S.typeName
  const first = word[0]
  if (first >= 'A' && first <= 'Z') return word.length > 1 && word === word.toUpperCase() ? S.constantName : S.typeName
  if (nextChar(text, end) === '(') return S.functionName
  return S.variable
}

function jsKeyword(word: string, text: string, end: number, o: JsOptions): string | null {
  if (JS_CONTROL.has(word)) return S.keyword
  if (word === 'import' || word === 'from') return S.importKeyword
  if (word === 'export') return S.exportKeyword
  if (word === 'as') return S.asKeyword
  if (word === 'function') return S.functionStorage
  if (word === 'class') return S.classStorage
  if (JS_STORAGE.has(word)) return S.storage
  if (o.ts && JS_CONTEXTUAL_STORAGE.has(word) && /[\p{L}_$]/u.test(nextChar(text, end))) return S.storage
  if (word === 'async') return S.asyncModifier
  if (JS_MODIFIERS.has(word)) return S.modifier
  if (word === 'new') return S.newOperator
  if (o.ts && TS_PRIMITIVES.has(word)) return S.primitive
  if (JS_EXPRESSION.has(word) || word === 'void') return S.expression
  if (JS_CONSTANTS.has(word)) return S.constant
  if (word === 'this' || word === 'super') return S.language
  return null
}

/** Template text from `i` (the token starts at `start`): up to its end, a `${` or `to`. */
function templatePart(text: string, start: number, i: number, to: number, st: JsState, out: Token[]): number {
  for (; i < to; i++) {
    const c = text[i]
    if (c === '\\') { i++; continue }
    if (c === '`') {
      push(out, start, i + 1, S.template)
      st.stack.pop()
      st.value = true
      return i + 1
    }
    if (c === '$' && text[i + 1] === '{') {
      push(out, start, i, S.template)
      push(out, i, i + 2, S.templateExpression)
      st.stack.push({ k: 'e', d: 0 })
      st.value = false
      return i + 2
    }
  }
  push(out, start, to, S.template)
  return to
}

/** End of a regex literal starting at the `/` at i, or -1 when it is not one. */
function regexEnd(text: string, i: number, to: number): number {
  let inClass = false
  for (let j = i + 1; j < to; j++) {
    const c = text[j]
    if (c === '\\') j++
    else if (c === '[') inClass = true
    else if (c === ']') inClass = false
    else if (c === '/' && !inClass) {
      if (j === i + 1) return -1
      const flags = matchAt(/[a-z]*/y, text, j + 1)!
      return j + 1 + flags.length
    }
  }
  return -1
}

/** `<name`, `</name>` or `<>` at i. */
function jsxTag(text: string, i: number, to: number, st: JsState, out: Token[]): number {
  const closing = text[i + 1] === '/'
  const open = closing ? 2 : 1
  push(out, i, i + open, S.tagPunctuation)
  let j = i + open
  const name = matchAt(JSX_NAME, text, j)
  if (name) {
    push(out, j, j + name.length, name[0] >= 'A' && name[0] <= 'Z' ? S.component : S.tag)
    j += name.length
  }
  if (closing) {
    while (j < to && (text[j] === ' ' || text[j] === '\t')) j++
    if (text[j] === '>') {
      push(out, j, j + 1, S.tagPunctuation)
      j++
    }
    if (st.stack[st.stack.length - 1]?.k === 'J') st.stack.pop()
    st.value = true
    return j
  }
  st.stack.push({ k: 'A', d: 0 })
  return j
}

/** Inside a JSX opening tag: attributes, up to `>` or `/>`. */
function jsxAttributes(text: string, i: number, to: number, st: JsState, out: Token[]): number {
  while (i < to) {
    const c = text[i]
    if (c === ' ' || c === '\t' || c === '=') { i++; continue }
    if (c === '>' || (c === '/' && text[i + 1] === '>')) {
      const len = c === '>' ? 1 : 2
      push(out, i, i + len, S.tagPunctuation)
      st.stack.pop()
      if (len === 1) st.stack.push({ k: 'J', d: 0 })
      else st.value = st.stack[st.stack.length - 1]?.k !== 'J'
      return i + len
    }
    if (c === '{') {
      st.stack.push({ k: 'x', d: 0 })
      st.value = false
      return i + 1
    }
    if (c === '"' || c === "'") {
      const end = closeQuote(text, i + 1, to, c)
      push(out, i, end < 0 ? to : end, S.string)
      if (end < 0) return to
      i = end
      continue
    }
    const name = matchAt(JSX_ATTRIBUTE, text, i)
    if (name) {
      push(out, i, i + name.length, S.attribute)
      i += name.length
      continue
    }
    i++
  }
  return i
}

// --- CSS / SCSS -------------------------------------------------------------

type CssState = {
  depth: number
  comment: boolean
  /** sel: selectors, decl: a property name, value: after `:`, at: an @rule. */
  ctx: 'sel' | 'decl' | 'value' | 'at'
  /** A statement starts: decide its context at the next character. */
  start: boolean
  /** A quoted string cut by a Django tag. */
  q: string | null
}

function cssInitial(): CssState {
  return { depth: 0, comment: false, ctx: 'sel', start: true, q: null }
}

const CSS_IDENT = /-?-?[\p{L}_][\p{L}\p{N}_-]*/uy
const CSS_NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
const CSS_DECLARATION = /^\s*(?:\$|--)?[\p{L}_-][\p{L}\p{N}_-]*\s*:(?:\s|$)/u

function cssLine(scss: boolean) {
  return (text: string, st: CssState, out: Token[]): void => {
    cssScan(text, 0, text.length, st, out, scss)
    st.q = null
  }
}

/** Tokenizes text[from, to) as CSS, going on from `st`. */
function cssScan(text: string, from: number, to: number, st: CssState, out: Token[], scss: boolean): void {
  let i = from
  while (i < to) {
    const c = text[i]
    if (st.comment) {
      const end = text.indexOf('*/', i)
      const stop = end < 0 || end + 2 > to ? to : end + 2
      push(out, i, stop, S.blockComment)
      if (stop === end + 2) st.comment = false
      i = stop
      continue
    }
    if (st.q) {
      const end = closeQuote(text, i, to, st.q)
      push(out, i, end < 0 ? to : end, S.string)
      if (end < 0) return
      st.q = null
      i = end
      continue
    }
    if (c === ' ' || c === '\t') { i++; continue }
    if (c === '/' && text[i + 1] === '*') { st.comment = true; continue }
    if (scss && c === '/' && text[i + 1] === '/' && text[i - 1] !== ':') { push(out, i, to, S.comment); return }
    if (st.start) {
      st.start = false
      st.ctx = cssContext(text, i, to, st.depth)
    }
    if (c === '"' || c === "'") {
      const end = closeQuote(text, i + 1, to, c)
      push(out, i, end < 0 ? to : end, S.string)
      if (end < 0) { st.q = c; return }
      i = end
      continue
    }
    if (c === '{') {
      if (text[i - 1] === '#') { i++; continue } // #{} interpolation
      st.depth++
      st.start = true
      i++
      continue
    }
    if (c === '}') {
      st.depth = Math.max(0, st.depth - 1)
      st.start = true
      i++
      continue
    }
    if (c === ';') { st.start = true; i++; continue }
    i = st.ctx === 'sel' ? cssSelector(text, i, st, out) : cssDeclaration(text, i, st, out)
  }
}

function cssContext(text: string, i: number, to: number, depth: number): CssState['ctx'] {
  if (text[i] === '@') return 'at'
  for (let j = i; j < to; j++) {
    const c = text[j]
    if (c === '{' && text[j - 1] !== '#') return 'sel'
    if (c === ';' || c === '}') return 'decl'
  }
  // No `;`, `{` or `}` on the line: `name: value` or a selector going on below.
  return depth > 0 && CSS_DECLARATION.test(text.slice(i, to)) ? 'decl' : 'sel'
}

function cssSelector(text: string, i: number, st: CssState, out: Token[]): number {
  const c = text[i]
  if (c === '&') { push(out, i, i + 1, S.parentSelector); return i + 1 }
  if (c === '.' || c === '#') {
    const name = matchAt(CSS_IDENT, text, i + 1)
    if (!name) return i + 1
    push(out, i, i + 1 + name.length, c === '.' ? S.cssClass : S.cssId)
    return i + 1 + name.length
  }
  if (c === ':') {
    const colons = text[i + 1] === ':' ? 2 : 1
    const name = matchAt(CSS_IDENT, text, i + colons)
    if (!name) return i + colons
    push(out, i, i + colons + name.length, colons === 2 ? S.pseudoElement : S.pseudoClass)
    return i + colons + name.length
  }
  if (c === '[') {
    const name = matchAt(CSS_IDENT, text, i + 1)
    if (name) push(out, i + 1, i + 1 + name.length, S.attribute)
    return i + 1 + (name?.length ?? 0)
  }
  const name = matchAt(CSS_IDENT, text, i)
  if (name) {
    push(out, i, i + name.length, S.tag)
    return i + name.length
  }
  return i + 1
}

function cssDeclaration(text: string, i: number, st: CssState, out: Token[]): number {
  const c = text[i]
  if (st.ctx === 'at' && c === '@') {
    const name = matchAt(/@[\p{L}\p{N}_-]+/uy, text, i)
    if (name) { push(out, i, i + name.length, S.atRule); return i + name.length }
  }
  if (c === ':' && st.ctx === 'decl') { st.ctx = 'value'; return i + 1 }
  if (c === '$') {
    const name = matchAt(/\$[\p{L}\p{N}_-]+/uy, text, i)
    if (name) { push(out, i, i + name.length, S.scssVariable); return i + name.length }
  }
  if (st.ctx === 'value' || st.ctx === 'at') {
    if (c === '#') {
      const color = matchAt(/#[\da-fA-F]{3,8}\b/y, text, i)
      if (color) { push(out, i, i + color.length, S.color); return i + color.length }
    }
    if (c === '!') {
      const m = matchAt(/!\s*important\b/y, text, i)
      if (m) { push(out, i, i + m.length, S.important); return i + m.length }
    }
    const next = text[i + 1] ?? ''
    if ((c >= '0' && c <= '9') || ((c === '.' || c === '-' || c === '+') && /[\d.]/.test(next))) {
      const m = matchAt(CSS_NUMBER, text, i)
      if (m) {
        push(out, i, i + m.length, S.number)
        const unit = matchAt(/[a-zA-Z%]+/y, text, i + m.length)
        if (unit) push(out, i + m.length, i + m.length + unit.length, S.unit)
        return i + m.length + (unit?.length ?? 0)
      }
    }
  }
  const name = matchAt(CSS_IDENT, text, i)
  if (!name) return i + 1
  const end = i + name.length
  let scope: string | null
  if (name.startsWith('--')) scope = S.cssVariable
  else if (st.ctx === 'decl') scope = S.propertyName
  else if (text[end] === '(') scope = S.supportFunction
  else if (st.ctx === 'at') scope = nextChar(text, end) === ':' ? S.propertyName : null
  else scope = S.propertyValue
  if (scope) push(out, i, end, scope)
  return end
}

// --- JSON -------------------------------------------------------------------

type JsonState = { comment: boolean }

const JSON_NUMBER = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y

function jsonLine(text: string, st: JsonState, out: Token[]): void {
  const n = text.length
  let i = 0
  while (i < n) {
    const c = text[i]
    if (st.comment) {
      const end = text.indexOf('*/', i)
      push(out, i, end < 0 ? n : end + 2, S.blockComment)
      if (end < 0) return
      st.comment = false
      i = end + 2
      continue
    }
    if (c === '/' && text[i + 1] === '/') { push(out, i, n, S.comment); return }
    if (c === '/' && text[i + 1] === '*') { st.comment = true; continue }
    if (c === '"') {
      const end = closeQuote(text, i + 1, n, '"')
      const stop = end < 0 ? n : end
      push(out, i, stop, nextChar(text, stop) === ':' ? S.propertyName : S.string)
      i = stop
      continue
    }
    if (c === '-' || (c >= '0' && c <= '9')) {
      const m = matchAt(JSON_NUMBER, text, i)
      if (m) { push(out, i, i + m.length, S.number); i += m.length; continue }
    }
    const word = matchAt(/[a-zA-Z]+/y, text, i)
    if (word) {
      if (word === 'true' || word === 'false' || word === 'null') push(out, i, i + word.length, S.constant)
      i += word.length
      continue
    }
    i++
  }
}

// --- HTML and Django templates ----------------------------------------------

type HtmlState = {
  mode: 'text' | 'comment' | 'djcomment' | 'tag' | 'script' | 'style'
  /** The tag being opened (lowercase; '' for a closing tag). */
  tag: string
  /** Open quote of an attribute value. */
  q: string | null
  /** After `=`: an unquoted value may follow. */
  eq: boolean
  /** State of the <script> or <style> inside. */
  inner: JsState | CssState | null
}

function htmlInitial(): HtmlState {
  return { mode: 'text', tag: '', q: null, eq: false, inner: null }
}

const DJANGO_START = /\{[{%#]/g
const HTML_NAME = /[\p{L}][\p{L}\p{N}_:.-]*/uy
const HTML_ATTRIBUTE = /[^\s"'>\/=]+/y
const DJANGO_KEYWORDS = wordSet('and or not in is')
const DJANGO_CONTROL = wordSet('as with by only')
const DJANGO_CONSTANTS = wordSet('True False None true false none')
const SCRIPT_OPTIONS: JsOptions = { jsx: false, ts: false }

function djangoAt(text: string, i: number, to = text.length): number {
  DJANGO_START.lastIndex = i
  const m = DJANGO_START.exec(text)
  return m && m.index < to ? m.index : -1
}

function htmlLine(text: string, st: HtmlState, out: Token[]): void {
  const n = text.length
  let i = 0
  while (i < n) {
    if (st.mode === 'djcomment') {
      const m = /\{%-?\s*endcomment\s*-?%\}/g
      m.lastIndex = i
      const found = m.exec(text)
      push(out, i, found ? m.lastIndex : n, S.blockComment)
      if (!found) return
      st.mode = 'text'
      i = m.lastIndex
      continue
    }
    if (st.mode === 'comment') {
      const end = text.indexOf('-->', i)
      push(out, i, end < 0 ? n : end + 3, S.blockComment)
      if (end < 0) return
      st.mode = 'text'
      i = end + 3
      continue
    }
    if (st.mode === 'script' || st.mode === 'style') { i = embedded(text, i, st, out); continue }
    if (st.mode === 'tag') { i = htmlTag(text, i, st, out); continue }
    // Text: the next tag, entity or Django tag.
    const c = text[i]
    if (c === '{' && (text[i + 1] === '{' || text[i + 1] === '%' || text[i + 1] === '#')) { i = django(text, i, st, out); continue }
    if (c === '&') {
      const m = matchAt(/&(?:#\d+|#x[\da-fA-F]+|[a-zA-Z][a-zA-Z\d]*);/y, text, i)
      if (m) { push(out, i, i + m.length, S.entity); i += m.length; continue }
    }
    if (c === '<') {
      if (text.startsWith('<!--', i)) { st.mode = 'comment'; continue }
      const closing = text[i + 1] === '/'
      const bang = text[i + 1] === '!'
      const open = closing || bang ? 2 : 1
      const name = matchAt(HTML_NAME, text, i + open)
      if (name) {
        push(out, i, i + open, S.tagPunctuation)
        push(out, i + open, i + open + name.length, S.tag)
        st.mode = 'tag'
        st.tag = closing ? '' : name.toLowerCase()
        st.q = null
        st.eq = false
        i += open + name.length
        continue
      }
    }
    i++
  }
  if (st.inner && 'stack' in st.inner) jsLineEnd(st.inner)
  if (st.inner && 'depth' in st.inner) st.inner.q = null
}

function htmlTag(text: string, i: number, st: HtmlState, out: Token[]): number {
  const n = text.length
  const c = text[i]
  if (c === '{' && (text[i + 1] === '{' || text[i + 1] === '%' || text[i + 1] === '#')) return django(text, i, st, out)
  if (st.q) {
    let j = i
    for (; j < n; j++) {
      if (text[j] === st.q) break
      if (text[j] === '{' && /[{%#]/.test(text[j + 1] ?? '')) break
    }
    if (j < n && text[j] === st.q) {
      push(out, i, j + 1, S.string)
      st.q = null
      return j + 1
    }
    push(out, i, j, S.string)
    return j
  }
  if (c === ' ' || c === '\t') return i + 1
  if (c === '>' || (c === '/' && text[i + 1] === '>')) {
    const len = c === '>' ? 1 : 2
    push(out, i, i + len, S.tagPunctuation)
    st.mode = len === 1 && st.tag === 'script' ? 'script' : len === 1 && st.tag === 'style' ? 'style' : 'text'
    st.inner = st.mode === 'script' ? jsInitial() : st.mode === 'style' ? cssInitial() : null
    return i + len
  }
  if (c === '=') { st.eq = true; return i + 1 }
  if (c === '"' || c === "'") {
    st.eq = false
    let j = i + 1
    for (; j < n; j++) {
      if (text[j] === c) break
      if (text[j] === '{' && /[{%#]/.test(text[j + 1] ?? '')) break
    }
    if (j < n && text[j] === c) {
      push(out, i, j + 1, S.string)
      return j + 1
    }
    push(out, i, j, S.string)
    st.q = c
    return j
  }
  const name = matchAt(HTML_ATTRIBUTE, text, i)
  if (!name) return i + 1
  push(out, i, i + name.length, st.eq ? S.unquoted : S.attribute)
  st.eq = false
  return i + name.length
}

/** Lines of a <script> or <style>, up to its closing tag; Django tags inside too. */
function embedded(text: string, i: number, st: HtmlState, out: Token[]): number {
  const n = text.length
  const close = new RegExp(`</${st.mode}`, 'ig')
  close.lastIndex = i
  const found = close.exec(text)
  const end = found ? found.index : n
  while (i < end) {
    const d = djangoAt(text, i, end)
    const stop = d < 0 ? end : d
    if (st.mode === 'script') jsScan(text, i, stop, st.inner as JsState, out, SCRIPT_OPTIONS)
    else cssScan(text, i, stop, st.inner as CssState, out, false)
    i = d < 0 ? end : django(text, d, st, out)
  }
  if (found) {
    st.mode = 'text'
    st.inner = null
  }
  return end
}

/** A Django/Jinja tag at i: `{# #}`, `{{ }}` or `{% %}`. */
function django(text: string, i: number, st: HtmlState, out: Token[]): number {
  const n = text.length
  const kind = text[i + 1]
  if (kind === '#') {
    const end = text.indexOf('#}', i + 2)
    push(out, i, end < 0 ? n : end + 2, S.blockComment)
    return end < 0 ? n : end + 2
  }
  const closer = kind === '{' ? '}}' : '%}'
  let end = text.indexOf(closer, i + 2)
  if (end < 0) end = n
  let inner = i + 2
  if (text[inner] === '-') inner++
  let innerEnd = end
  if (text[innerEnd - 1] === '-') innerEnd--
  if (kind === '%' && /^\s*comment\b/.test(text.slice(inner, innerEnd))) {
    push(out, i, end < n ? end + 2 : n, S.blockComment)
    st.mode = 'djcomment'
    return end < n ? end + 2 : n
  }
  push(out, i, inner, S.embedded)
  let first = kind === '%'
  let prev = ''
  let j = inner
  while (j < innerEnd) {
    const c = text[j]
    if (c === ' ' || c === '\t') { j++; continue }
    if (c === '"' || c === "'") {
      const close = closeQuote(text, j + 1, innerEnd, c)
      push(out, j, close < 0 ? innerEnd : close, S.string)
      j = close < 0 ? innerEnd : close
      prev = ''
      continue
    }
    if ((c >= '0' && c <= '9') || (c === '-' && /\d/.test(text[j + 1] ?? ''))) {
      const m = matchAt(/-?\d+(?:\.\d+)?/y, text, j)!
      push(out, j, j + m.length, S.number)
      j += m.length
      prev = ''
      continue
    }
    const word = matchAt(PY_IDENT, text, j)
    if (word) {
      let scope: string
      if (first) scope = S.keyword
      else if (prev === '|') scope = S.functionName
      else if (prev === '.') scope = S.property
      else if (DJANGO_KEYWORDS.has(word)) scope = S.logical
      else if (DJANGO_CONTROL.has(word)) scope = S.keyword
      else if (DJANGO_CONSTANTS.has(word)) scope = S.constant
      else scope = S.variable
      push(out, j, j + word.length, scope)
      first = false
      prev = ''
      j += word.length
      continue
    }
    prev = c
    j++
  }
  if (end < n) push(out, innerEnd, end + 2, S.embedded)
  return end < n ? end + 2 : n
}

// --- Table ------------------------------------------------------------------

function plainLine(): void {}

const TOKENIZERS: Record<Lang, Tokenizer> = {
  python: { initial: () => ({ str: null, params: 0, paramStart: false, def: false }), line: pythonLine },
  html: { initial: htmlInitial, line: htmlLine },
  js: { initial: jsInitial, line: jsLine({ jsx: true, ts: false }) },
  jsx: { initial: jsInitial, line: jsLine({ jsx: true, ts: false }) },
  ts: { initial: jsInitial, line: jsLine({ jsx: false, ts: true }) },
  tsx: { initial: jsInitial, line: jsLine({ jsx: true, ts: true }) },
  css: { initial: cssInitial, line: cssLine(false) },
  scss: { initial: cssInitial, line: cssLine(true) },
  json: { initial: () => ({ comment: false }), line: jsonLine },
  plain: { initial: () => ({}), line: plainLine }
}
