// The Vista previa zone: the file of the selected coincidencia under the list,
// with line numbers, its line highlighted and centred, and more lines loaded
// while scrolling (window logic in src/shared/preview-window.ts). Its header
// shows the file's icon, name, folder and line, and «Abrir» (as Enter opens
// the coincidencia). Double click on a line opens the file there.
//
// For Ctrl+click (#10): every line is `div.pline[data-line]` holding
// `span.pnum` (the number) and `span.ptext` with ONE text node of the line's
// full text, so `positionAt` maps a mouse event to (line, column) with the
// column 1-based in UTF-16 units, as Match.column. Lines are only added at
// either end, never rebuilt, so underlines drawn on them survive scrolling.
// The coincidencia's hits are a CSS Custom Highlight over that same text node
// (::highlight(preview-hit) in search.html), so the node stays single; so are
// the syntax colours (editor/syntax-colors.ts, from shared/highlight.ts with
// the state the worker gives for each chunk's first line).
// Built from DOM nodes, never innerHTML with file content.
import type { Match, PreviewInput, PreviewResult } from '../src/shared/protocol.ts'
import { splitPath } from '../src/shared/paths.ts'
import { lineHitRanges } from '../src/shared/results.ts'
import {
  edgeReached,
  initialRequest,
  mergeChunk,
  moreRequest,
  windowOf,
  type Direction,
  type PreviewWindow
} from '../src/shared/preview-window.ts'
import { fileLook } from '../src/shared/file-types.ts'
import { highlightLines, languageOf, type Token } from '../src/shared/highlight.ts'
import { failureText, request } from './bridge.ts'
import { fileIcon, iconMarkup } from './icons.ts'
import { SYNTAX_PRIORITY, syntaxColors } from './syntax-colors.ts'

export type Position = { path: string; line: number; column: number }

export type Preview = {
  /** Shows the file of a coincidencia (null clears the zone). */
  show: (match: Match | null) => void
  /** The (line, column) under a mouse event inside the preview, or null. */
  positionAt: (e: { clientX: number; clientY: number; target: EventTarget | null }) => Position | null
  /** The lines container (`.pline` children), for underlines and clicks (#10). */
  element: HTMLElement
}

/** The CSS Custom Highlight of the coincidencia's hits in its line. */
const HIT_HIGHLIGHT = 'preview-hit'

export function previewZone(root: HTMLElement, onOpen: (pos: Position) => void): Preview {
  // CSS Custom Highlights (Chromium 105+); without them only the line is highlighted.
  // HighlightRegistry is maplike, but TypeScript's DOM types leave out its Map methods.
  const highlights = typeof Highlight === 'function' ? (CSS.highlights as unknown as Map<string, Highlight>) : undefined
  const colors = syntaxColors()
  const title = document.createElement('div')
  title.className = 'pv-h'
  const openButton = document.createElement('button')
  openButton.type = 'button'
  openButton.className = 'btn'
  openButton.title = 'Abrir en el editor (Enter)'
  openButton.innerHTML = iconMarkup('external-link', 12) // static markup
  openButton.append('Abrir')
  openButton.addEventListener('click', () => {
    if (path) onOpen({ path, line: hitLine, column: hitColumn })
  })
  const body = document.createElement('div')
  body.className = 'pv-body'
  const lines = document.createElement('div')
  lines.className = 'pv-lines'
  body.append(lines)
  root.replaceChildren(title, body)

  let path = ''
  let hitLine = 0
  let hitColumn = 1
  /** The hits of the shown coincidencia in its full line. */
  let hitRanges: [number, number][] = []
  let win: PreviewWindow | null = null
  let controller: AbortController | null = null
  let loading = false
  let generation = 0

  /** The rows of an answer, coloured from the state its first line starts in. */
  function rowsOf(res: { first: number; lines: string[]; state: string }): HTMLDivElement[] {
    const { tokens } = highlightLines(languageOf(path), res.lines, res.state)
    return res.lines.map((t, i) => lineEl(res.first + i, t, tokens[i]))
  }

  function lineEl(n: number, text: string, tokens: readonly Token[]): HTMLDivElement {
    const row = document.createElement('div')
    row.className = 'pline'
    row.dataset.line = String(n)
    if (n === hitLine) row.classList.add('hit')
    const num = document.createElement('span')
    num.className = 'pnum'
    num.textContent = String(n)
    const t = document.createElement('span')
    t.className = 'ptext'
    const node = document.createTextNode(text)
    t.append(node)
    colors.paint(node, tokens)
    row.append(num, t)
    return row
  }

  /** Highlights the hits on the coincidencia's line (when it is drawn). */
  function paintHits(): void {
    if (!highlights) return
    const node = lines.querySelector('.pline.hit .ptext')?.firstChild
    const length = node?.textContent?.length ?? 0
    const ranges = node
      ? hitRanges
          .filter(([start, end]) => start < length && end > start)
          .map(([start, end]) => {
            const r = new Range()
            r.setStart(node, start)
            r.setEnd(node, Math.min(end, length))
            return r
          })
      : []
    if (ranges.length) {
      const hit = new Highlight(...ranges)
      hit.priority = SYNTAX_PRIORITY + 1
      highlights.set(HIT_HIGHLIGHT, hit)
    }
    else highlights.delete(HIT_HIGHLIGHT)
  }

  function notice(text: string): void {
    const n = document.createElement('div')
    n.className = 'pv-notice'
    n.textContent = text
    lines.replaceChildren(n)
  }

  function clear(): void {
    generation++
    controller?.abort()
    controller = null
    win = null
    path = ''
    hitLine = 0
    hitRanges = []
    paintHits()
    colors.clear()
    loading = false
    title.replaceChildren()
    lines.replaceChildren()
    root.hidden = true
  }

  async function more(dir: Direction): Promise<void> {
    if (!win || loading || !controller) return
    const req = moreRequest(path, win, dir)
    if (!req) return
    const mine = generation
    loading = true
    try {
      const res = await fetchRange(req, controller.signal)
      if (mine !== generation || !res.ok) return
      const rows = rowsOf(res)
      if (dir === 'down') lines.append(...rows)
      else {
        // Keep what the reader sees where it was while lines appear above.
        const before = body.scrollHeight
        lines.prepend(...rows)
        body.scrollTop += body.scrollHeight - before
      }
      win = mergeChunk(win, res)
    } catch {
      // Aborted or the worker is gone: scrolling again retries.
    } finally {
      if (mine === generation) loading = false
    }
  }

  body.addEventListener('scroll', () => {
    const edge = edgeReached(body)
    if (edge) void more(edge)
  })

  function positionAt(e: { clientX: number; clientY: number; target: EventTarget | null }): Position | null {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.pline') : null
    if (!el || !lines.contains(el)) return null
    const line = Number(el.dataset.line)
    const text = el.querySelector('.ptext')
    let column = 1
    if (text) {
      const doc = document as Document & {
        caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
        caretRangeFromPoint?: (x: number, y: number) => Range | null
      }
      const at = doc.caretPositionFromPoint?.(e.clientX, e.clientY)
      const range = at ? null : doc.caretRangeFromPoint?.(e.clientX, e.clientY)
      const node = at?.offsetNode ?? range?.startContainer
      const offset = at?.offset ?? range?.startOffset ?? 0
      if (node && text.contains(node)) column = offset + 1
    }
    return { path, line, column }
  }

  lines.addEventListener('dblclick', (e) => {
    const pos = positionAt(e)
    if (pos) onOpen(pos)
  })

  return {
    element: lines,
    positionAt,
    show(match) {
      if (!match) return clear()
      if (match.path === path && match.line === hitLine) {
        hitColumn = match.column
        hitRanges = lineHitRanges(match)
        paintHits()
        return
      }
      clear()
      root.hidden = false
      path = match.path
      hitLine = match.line
      hitColumn = match.column
      hitRanges = lineHitRanges(match)
      const where = splitPath(match.path)
      const name = document.createElement('span')
      name.className = 'pv-name'
      name.textContent = where.name
      name.title = match.path
      const folder = document.createElement('span')
      folder.className = 'pv-where'
      folder.textContent = where.dir ? `${where.dir} · línea ${match.line}` : `línea ${match.line}`
      title.append(fileIcon(fileLook(match.path)), name, folder, openButton)

      const mine = generation
      controller = new AbortController()
      loading = true
      fetchRange(initialRequest(path, hitLine), controller.signal).then(
        (res) => {
          if (mine !== generation) return
          loading = false
          if (!res.ok) return notice(res.error)
          lines.replaceChildren(...rowsOf(res))
          win = windowOf(res)
          paintHits()
          lines.querySelector('.hit')?.scrollIntoView({ block: 'center' })
        },
        (err) => {
          if (mine !== generation) return
          loading = false
          notice(failureText(err))
        }
      )
    }
  }
}

function fetchRange(input: PreviewInput, signal: AbortSignal): Promise<PreviewResult> {
  return request<PreviewResult>('preview', input, { signal, timeoutMs: 15_000 })
}
