// The `search` handler: runs ripgrep over the workspace and answers with its
// coincidencias. Literal unless the .* mode is on, respecting .gitignore,
// skipping binary files and always leaving out the search document's folder.
// The answer fits 1 MiB: long lines are trimmed around the hit, there are at
// most `limit` coincidencias, and a byte budget stops earlier if needed.
// Aborting `signal` (the tab sent a newer consulta) kills ripgrep.
import type { HandlerContext } from './handlers.ts'
import { NO_RIPGREP, runRipgrep } from './ripgrep.ts'
import { GIT_DOCUMENT_FOLDER, HIDDEN_DOCUMENT_FOLDER } from './search-location.ts'
import { SEARCH_LIMIT } from './shared/protocol.ts'
import type { Match, SearchInput, SearchResult } from './shared/protocol.ts'

/** Longest `text` of a coincidencia (UTF-16 code units, without the `…` marks). */
export const MAX_LINE = 240
/** Characters kept before the first hit when a long line is trimmed. */
const CONTEXT_BEFORE = 60
/** Most bytes of coincidencias in one answer (requests answer at most 1 MiB). */
const MAX_ANSWER_BYTES = 900 * 1024

/** The handler's input, read defensively (it comes from the tab as JSON). */
function readInput(raw: any): Required<SearchInput> {
  const limit = Number.isInteger(raw?.limit) && raw.limit > 0 ? Math.min(raw.limit, SEARCH_LIMIT) : SEARCH_LIMIT
  const mask = Array.isArray(raw?.mask) ? raw.mask.filter((g: unknown) => typeof g === 'string' && g.trim()) : null
  return {
    query: typeof raw?.query === 'string' ? raw.query : '',
    caseSensitive: raw?.caseSensitive === true,
    wholeWord: raw?.wholeWord === true,
    regex: raw?.regex === true,
    mask: mask && mask.length ? mask : null,
    limit
  }
}

/** ripgrep's arguments for a search (the path `.` last: without it rg would read stdin). */
function ripgrepArgs(input: Required<SearchInput>): string[] {
  const args = ['--json', '--no-config', input.caseSensitive ? '--case-sensitive' : '--ignore-case']
  if (input.wholeWord) args.push('--word-regexp')
  if (!input.regex) args.push('--fixed-strings')
  for (const glob of input.mask ?? []) args.push('--glob', glob.trim())
  args.push('--glob', `!/${HIDDEN_DOCUMENT_FOLDER}/`, '--glob', `!/${GIT_DOCUMENT_FOLDER}/`)
  args.push('--regexp', input.query, '--', '.')
  return args
}

type RgData = { text?: string; bytes?: string }
type RgMatch = {
  path: RgData
  lines: RgData
  line_number: number
  submatches: { start: number; end: number }[]
}

function bytesOf(data: RgData): Buffer {
  return data.bytes !== undefined ? Buffer.from(data.bytes, 'base64') : Buffer.from(data.text ?? '', 'utf8')
}

/** `./docencia\views.py` -> `docencia/views.py`. */
function relativePath(data: RgData): string {
  return bytesOf(data).toString('utf8').replace(/\\/g, '/').replace(/^\.\//, '')
}

/**
 * The text and ranges of a long line, cut to MAX_LINE around its first hit,
 * with `…` where it was cut.
 */
export function trimLine(line: string, ranges: [number, number][]): { text: string; ranges: [number, number][] } {
  if (line.length <= MAX_LINE) return { text: line, ranges }
  const first = ranges[0]?.[0] ?? 0
  let start = Math.max(0, Math.min(first - CONTEXT_BEFORE, line.length - MAX_LINE))
  let end = Math.min(line.length, start + MAX_LINE)
  // Never split a surrogate pair.
  if (start > 0 && /[\uDC00-\uDFFF]/.test(line[start])) start++
  if (end < line.length && /[\uDC00-\uDFFF]/.test(line[end])) end--
  const before = start > 0 ? '…' : ''
  const after = end < line.length ? '…' : ''
  const shift = before.length - start
  const kept: [number, number][] = []
  for (const [s, e] of ranges) {
    const cs = Math.max(s, start)
    const ce = Math.min(e, end)
    if (ce > cs) kept.push([cs + shift, ce + shift])
  }
  return { text: before + line.slice(start, end) + after, ranges: kept }
}

/** A ripgrep `match` event as a coincidencia. */
function toMatch(data: RgMatch): Match {
  const bytes = bytesOf(data.lines)
  const utf16 = (offset: number) => bytes.subarray(0, offset).toString('utf8').length
  const full = bytes.toString('utf8').replace(/\r?\n$/, '')
  const ranges = data.submatches
    .map((m): [number, number] => [utf16(m.start), Math.min(utf16(m.end), full.length)])
    .filter(([s, e]) => e > s)
  const trimmed = trimLine(full, ranges)
  return {
    path: relativePath(data.path),
    line: data.line_number,
    column: (ranges[0]?.[0] ?? 0) + 1,
    text: trimmed.text,
    ranges: trimmed.ranges
  }
}

/** First lines of ripgrep's error output, as one readable message. */
function errorText(stderr: string, code: number): string {
  const lines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (code === -1 && stderr === NO_RIPGREP) return NO_RIPGREP
  return lines.length ? `ripgrep: ${lines.slice(0, 6).join(' ')}` : `ripgrep terminó con el código ${code}.`
}

/** The message for a regex ripgrep could not parse: its reason (`unclosed group`) without the pattern dump. */
function invalidRegexText(query: string, stderr: string): string {
  const reasons = [...stderr.matchAll(/^error: (.+)$/gm)].map((m) => m[1].trim())
  return `Expresión regular inválida «${query}»${reasons.length ? `: ${reasons[reasons.length - 1]}` : '.'}`
}

/** Searches `root`; the core of the handler, for a workspace already resolved. */
export async function searchFolder(root: string, raw: unknown, signal: AbortSignal): Promise<SearchResult> {
  const input = readInput(raw)
  if (!input.query.trim()) return { ok: true, matches: [], files: 0, total: 0, truncated: false }

  const matches: Match[] = []
  let bytes = 0
  let truncated = false
  let pending = ''
  // Stops ripgrep at the limit; also when the request is cancelled.
  const stop = new AbortController()
  const onAbort = () => stop.abort()
  signal.addEventListener('abort', onAbort, { once: true })

  const onLine = (line: string) => {
    if (truncated || !line.startsWith('{"type":"match"')) return
    let match: Match
    try {
      match = toMatch(JSON.parse(line).data as RgMatch)
    } catch {
      return // a line ripgrep cut short or we cannot read: skip it, keep the search alive
    }
    const size = Buffer.byteLength(JSON.stringify(match), 'utf8')
    if (matches.length >= input.limit || bytes + size > MAX_ANSWER_BYTES) {
      truncated = true
      stop.abort()
      return
    }
    matches.push(match)
    bytes += size
  }

  try {
    if (signal.aborted) stop.abort()
    const res = await runRipgrep({
      args: ripgrepArgs(input),
      cwd: root,
      signal: stop.signal,
      onStdout: (chunk) => {
        const lines = (pending + chunk).split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) onLine(line)
      }
    })
    if (pending) onLine(pending)
    if (signal.aborted) return { ok: false, error: 'Búsqueda cancelada.' }
    // 0: found, 1: nothing found, 2: an error (maybe after some matches, e.g. an unreadable file).
    if (!truncated && res.code !== 0 && res.code !== 1 && matches.length === 0) {
      if (input.regex && /regex parse error|error parsing/i.test(res.stderr)) {
        return { ok: false, error: invalidRegexText(input.query, res.stderr) }
      }
      return { ok: false, error: errorText(res.stderr, res.code) }
    }
  } finally {
    signal.removeEventListener('abort', onAbort)
  }

  matches.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line))
  const files = new Set(matches.map((m) => m.path)).size
  return { ok: true, matches, files, total: matches.length, truncated }
}

export async function searchHandler(input: unknown, ctx: HandlerContext): Promise<SearchResult> {
  const workspace = await ctx.workspace()
  return searchFolder(workspace.path, input, ctx.signal)
}
