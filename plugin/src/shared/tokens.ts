// The token under the cursor in a line of the Vista previa, for Ctrl+click:
// a quoted string that looks like a path (`"docencia/listado.html"`,
// `'css/app.css'`) or a Python identifier (`ProfesorView`). Pure: no DOM, no
// node:*; the frame underlines [start, end) and asks the worker for its Destinos
// (resolveTarget with the token's kind and text).

/** What resolveTarget looks for: a file path, or a Python symbol's definition. */
export type TokenKind = 'path' | 'symbol'

export type Token = {
  kind: TokenKind
  /** The path (without its quotes) or the identifier. */
  text: string
  /** [start, end) in the line, in UTF-16 code units (0-based). */
  start: number
  end: number
}

const QUOTES = `'"`


/**
 * Looks like a file path: an extension starting with a letter, and either a
 * folder (`a/b.html`) or a single dot (`base.html`), so `django.contrib.admin`
 * and `1.0` are not paths.
 */
export function looksLikePath(text: string): boolean {
  const s = text.replace(/\\/g, '/')
  const name = s.slice(s.lastIndexOf('/') + 1)
  if (!/^[^/]*\.[A-Za-z][A-Za-z0-9]*$/.test(name) || name.startsWith('.')) return false
  return s.includes('/') || name.split('.').length === 2
}

/**
 * The quoted string around offset `at` (between characters), as [start, end)
 * of its content: the nearest quotes on both sides, of the same kind, the left
 * one opening a string (an even number of that quote before it). Spaces may be
 * inside (`'mis docs/año 1.html'`); the code between two strings
 * (`'a.html' + obj.html + 'b.html'`) is no string.
 */
function quotedAt(line: string, at: number): [number, number] | null {
  let start = at
  while (start > 0 && !QUOTES.includes(line[start - 1])) start--
  let end = at
  while (end < line.length && !QUOTES.includes(line[end])) end++
  const open = line[start - 1]
  if (start === end || open === undefined || line[end] !== open) return null
  const before = line.slice(0, start - 1).split(open).length - 1
  return before % 2 === 0 ? [start, end] : null
}

/** Python symbols are Destinos only in the Vista previa of a `.py` file; elsewhere only paths. */
export function symbolsIn(path: string): boolean {
  return /\.py$/i.test(path)
}

/**
 * The token under `column` (1-based, as the Vista previa's positions: the
 * caret before the character at column - 1), or null when the cursor is not on
 * one. With `symbols: false` (a file that is not Python) only paths count.
 */
export function tokenAt(line: string, column: number, options: { symbols?: boolean } = {}): Token | null {
  const at = column - 1
  if (!Number.isInteger(at) || at < 0 || at > line.length) return null
  const quoted = quotedAt(line, at)
  if (quoted) {
    const text = line.slice(quoted[0], quoted[1])
    return looksLikePath(text) ? { kind: 'path', text, start: quoted[0], end: quoted[1] } : null
  }
  return options.symbols === false ? null : identifierAt(line, at)
}

const IDENT = /[\p{L}\p{N}_]/u

const KEYWORDS = new Set(
  ('False None True and as assert async await break class continue def del elif else except finally for from global if ' +
    'import in is lambda nonlocal not or pass raise return try while with yield self cls').split(' ')
)

/** The Python identifier at offset `at` (the character after it, else the one before). */
function identifierAt(line: string, at: number): Token | null {
  const on = (i: number): boolean => i >= 0 && i < line.length && IDENT.test(line[i])
  const i = on(at) ? at : on(at - 1) ? at - 1 : -1
  if (i < 0) return null
  let start = i
  while (on(start - 1)) start--
  let end = i + 1
  while (on(end)) end++
  const text = line.slice(start, end)
  if (/^\p{N}/u.test(text) || KEYWORDS.has(text)) return null
  return { kind: 'symbol', text, start, end }
}
