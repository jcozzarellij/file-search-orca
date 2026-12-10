// The window of the Vista previa: which range to ask for to centre the line of
// the coincidencia, and how to grow it while scrolling. Pure: no DOM; the frame
// feeds it scroll geometry and the worker's answers.
import { PREVIEW_MAX_LINES, type PreviewInput } from './protocol.ts'

/** Lines asked for when growing the window (and half of the first request, doubled). */
export const CHUNK = 100
/** Lines on each side of the coincidencia in the first request. */
export const HALF = 50
/** Distance to an edge (px) from which more lines are asked for. */
export const EDGE_PX = 200

/** The loaded lines: [first, last], and whether the file ends there. */
export type PreviewWindow = { first: number; last: number; atStart: boolean; atEnd: boolean }

export type PreviewChunk = { first: number; lines: readonly string[]; atStart: boolean; atEnd: boolean }

export type Direction = 'up' | 'down'

export function initialRequest(path: string, line: number): PreviewInput {
  return { path, line, before: HALF, after: HALF }
}

/** The window an answer makes (nothing loaded before). */
export function windowOf(chunk: PreviewChunk): PreviewWindow {
  return { first: chunk.first, last: chunk.first + chunk.lines.length - 1, atStart: chunk.atStart, atEnd: chunk.atEnd }
}

/** The request that loads the next lines in a direction; null at that edge of the file. */
export function moreRequest(path: string, win: PreviewWindow, dir: Direction): PreviewInput | null {
  const size = Math.min(CHUNK, PREVIEW_MAX_LINES)
  if (dir === 'down') return win.atEnd ? null : { path, line: win.last + 1, before: 0, after: size - 1 }
  return win.atStart || win.first <= 1 ? null : { path, line: win.first - 1, before: size - 1, after: 0 }
}

/** The window once an adjacent chunk is added. */
export function mergeChunk(win: PreviewWindow, chunk: PreviewChunk): PreviewWindow {
  const last = chunk.first + chunk.lines.length - 1
  return {
    first: Math.min(win.first, chunk.first),
    last: Math.max(win.last, last),
    atStart: win.atStart || chunk.atStart,
    atEnd: win.atEnd || chunk.atEnd
  }
}

export type ScrollGeometry = { scrollTop: number; clientHeight: number; scrollHeight: number }

/** Which edge the scroll is close to, to load more there. */
export function edgeReached(g: ScrollGeometry): Direction | null {
  if (g.scrollTop <= EDGE_PX) return 'up'
  if (g.scrollHeight - g.scrollTop - g.clientHeight <= EDGE_PX) return 'down'
  return null
}
