// The `search` handler: runs ripgrep over the workspace and answers with its
// coincidencias. Literal unless the .* mode is on, hidden files included,
// respecting .gitignore, skipping binary files and always leaving out `.git` and
// the search document's folder (WORKSPACE_FILTERS).
// The answer fits 1 MiB: long lines are trimmed around the hit, there are at
// most `limit` coincidencias, and a byte budget stops earlier if needed.
// Aborting `signal` (the tab sent a newer consulta) kills ripgrep.
// With `partialId` the tab also gets the first coincidencias while ripgrep
// still runs (SEARCH_PARTIAL_EVENT): a search that walks the whole workspace
// for a few hits (~2 s on 18 000 files) shows the first ones at ~100 ms.
import type { HandlerContext } from './handlers.ts'
import { WORKSPACE_FILTERS, byPathAndLine, ripgrepFailure, ripgrepPath, runRipgrep } from './ripgrep.ts'
import { SEARCH_LIMIT, SEARCH_PARTIAL_EVENT } from './shared/protocol.ts'
import type { Match, SearchInput, SearchPartial, SearchResult } from './shared/protocol.ts'

/** Longest `text` of a coincidencia (UTF-16 code units, without the `…` marks). */
export const MAX_LINE = 240
/** Characters kept before the first hit when a long line is trimmed. */
const CONTEXT_BEFORE = 60
/** Most bytes of coincidencias in one answer (requests answer at most 1 MiB). */
const MAX_ANSWER_BYTES = 900 * 1024

/**
 * When the coincidencias found so far go to the tab (onPartial): at once on
 * reaching PARTIAL_FIRST, else once PARTIAL_AFTER_MS passed with any; then at
 * most every PARTIAL_EVERY_MS while more arrive, up to PARTIAL_MAX of them
 * (a screenful and more; posts carry at most 256 KiB, 200 per 10 s).
 */
export const PARTIAL_FIRST = 50
const PARTIAL_AFTER_MS = 100
const PARTIAL_EVERY_MS = 250
const PARTIAL_MAX = 200
const PARTIAL_MAX_BYTES = 200 * 1024

/** The handler's input, read defensively (it comes from the tab as JSON). */
function readInput(raw: any): Required<Omit<SearchInput, 'partialId'>> {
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
function ripgrepArgs(input: Required<Omit<SearchInput, 'partialId'>>): string[] {
  const args = ['--json', '--no-config', input.caseSensitive ? '--case-sensitive' : '--ignore-case']
  if (input.wholeWord) args.push('--word-regexp')
  if (!input.regex) args.push('--fixed-strings')
  for (const glob of input.mask ?? []) args.push('--glob', glob.trim())
  // The filters last: with several matching globs the last one wins.
  args.push(...WORKSPACE_FILTERS)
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

function relativePath(data: RgData): string {
  return ripgrepPath(bytesOf(data).toString('utf8'))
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


/** The message for a regex ripgrep could not parse: its reason (`unclosed group`) without the pattern dump. */
function invalidRegexText(query: string, stderr: string): string {
  const reasons = [...stderr.matchAll(/^error: (.+)$/gm)].map((m) => m[1].trim())
  return `Expresión regular inválida «${query}»${reasons.length ? `: ${reasons[reasons.length - 1]}` : '.'}`
}

/** The answer for `matches` (sorted in place). */
function resultOf(matches: Match[], truncated: boolean): SearchResult {
  matches.sort(byPathAndLine)
  const files = new Set(matches.map((m) => m.path)).size
  return { ok: true, matches, files, total: matches.length, truncated }
}

/**
 * Searches `root`; the core of the handler, for a workspace already resolved.
 * `onPartial` gets the coincidencias found so far while ripgrep runs (see PARTIAL_FIRST).
 */
export async function searchFolder(
  root: string,
  raw: unknown,
  signal: AbortSignal,
  onPartial?: (partial: SearchResult) => void
): Promise<SearchResult> {
  const input = readInput(raw)
  if (!input.query.trim()) return { ok: true, matches: [], files: 0, total: 0, truncated: false }

  const matches: Match[] = []
  let bytes = 0
  let truncated = false
  let pending = ''
  let finished = false
  const started = Date.now()
  let posted = 0
  let postedAt = 0
  const report = () => {
    if (!onPartial || finished || truncated || matches.length <= posted) return
    if (matches.length > PARTIAL_MAX || bytes > PARTIAL_MAX_BYTES) return
    const now = Date.now()
    const due = posted === 0 ? matches.length >= PARTIAL_FIRST || now - started >= PARTIAL_AFTER_MS : now - postedAt >= PARTIAL_EVERY_MS
    if (!due) return
    posted = matches.length
    postedAt = now
    onPartial(resultOf([...matches], true))
  }
  const ticker = onPartial ? setInterval(report, PARTIAL_AFTER_MS) : null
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
    if (matches.length === PARTIAL_FIRST) report()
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
        report()
      }
    })
    if (pending) onLine(pending)
    if (signal.aborted) return { ok: false, error: 'Búsqueda cancelada.' }
    // 0: found, 1: nothing found, 2: an error (maybe after some matches, e.g. an unreadable file).
    if (!truncated && res.code !== 0 && res.code !== 1 && matches.length === 0) {
      if (input.regex && /regex parse error|error parsing/i.test(res.stderr)) {
        return { ok: false, error: invalidRegexText(input.query, res.stderr) }
      }
      return { ok: false, error: ripgrepFailure(res) }
    }
  } finally {
    finished = true
    if (ticker) clearInterval(ticker)
    signal.removeEventListener('abort', onAbort)
  }

  return resultOf(matches, truncated)
}

export async function searchHandler(input: any, ctx: HandlerContext): Promise<SearchResult> {
  const workspace = await ctx.workspace()
  const id = typeof input?.partialId === 'string' ? input.partialId : null
  const onPartial =
    id && ctx.panel
      ? (result: SearchResult) => {
          const payload: SearchPartial = { id, result }
          ctx.orca.panels.post(SEARCH_PARTIAL_EVENT, payload as any, { panel: ctx.panel })
        }
      : undefined
  return searchFolder(workspace.path, input, ctx.signal, onPartial)
}
