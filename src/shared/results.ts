// The results model of the search tab: the total of the status line and how
// each coincidencia's line is drawn (split into plain and highlighted parts).
// Pure: no DOM, tested without one.
import type { Match } from './protocol.ts'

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

/**
 * The hits of a coincidencia as [start, end) in its full line (UTF-16 code
 * units), for the Vista previa: `text` may be a trimmed piece of the line, and
 * `column` places its first hit.
 */
export function lineHitRanges(match: Match): [number, number][] {
  const first = match.ranges[0]
  if (!first) return []
  const shift = match.column - 1 - first[0]
  return match.ranges.map(([start, end]) => [start + shift, end + shift])
}
