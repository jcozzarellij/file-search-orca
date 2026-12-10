// The results model of the search tab: what the header says and how each
// coincidencia is drawn (the line split into plain and highlighted parts, and
// the folder, name and line on the right). Pure: no DOM, tested without one.
import type { Match, SearchResult } from './protocol.ts'

/** "20 coincidencias en 6 archivos"; "1000+ …" when the search hit its limit. */
export function headerText(r: { total: number; files: number; truncated: boolean }): string {
  const count = `${r.total}${r.truncated ? '+' : ''}`
  const matches = r.total === 1 && !r.truncated ? 'coincidencia' : 'coincidencias'
  const files = r.files === 1 ? 'archivo' : 'archivos'
  return `${count} ${matches} en ${r.files} ${files}`
}

/** A piece of a row: plain text or a highlighted hit. */
export type RowSegment = { text: string; hit: boolean }

/**
 * The row of a coincidencia: before / coincidencia / after (every hit of the
 * line highlighted), without the line's indentation.
 */
export function rowSegments(match: Match): RowSegment[] {
  const indent = match.text.length - match.text.trimStart().length
  const first = match.ranges[0]?.[0] ?? indent
  const from = Math.min(indent, first)
  const segments: RowSegment[] = []
  const push = (text: string, hit: boolean) => {
    if (text) segments.push({ text, hit })
  }
  let at = from
  for (const [start, end] of match.ranges) {
    if (end <= at) continue
    push(match.text.slice(at, Math.max(at, start)), false)
    push(match.text.slice(Math.max(at, start), end), true)
    at = end
  }
  push(match.text.slice(at), false)
  return segments
}

/** The right column of a row: `docencia` · `views.py` · 12. */
export function locationParts(match: Match): { folder: string; name: string; line: number } {
  const slash = match.path.lastIndexOf('/')
  return {
    folder: slash < 0 ? '' : match.path.slice(0, slash),
    name: match.path.slice(slash + 1),
    line: match.line
  }
}

/** Where the list is: no consulta, a search running, or a search answered. */
export type ListState = { kind: 'idle' } | { kind: 'searching' } | { kind: 'done'; result: SearchResult }

/** The line above the list for each state. */
export function statusText(state: ListState): string {
  switch (state.kind) {
    case 'idle':
      return ''
    case 'searching':
      return 'Buscando…'
    case 'done':
      if (!state.result.ok) return state.result.error
      return state.result.total === 0 ? 'Sin coincidencias' : headerText(state.result)
  }
}
