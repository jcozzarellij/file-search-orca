// The list zone of the search tab: the status line above the list (header with
// the totals, "Buscando…", "Sin coincidencias" or the error) and one row per
// coincidencia: the line with its hits highlighted and, on the right, folder,
// file name and line. Rows carry `data-index`; selection and opening (#8)
// listen on the list container and resolve the row from it, so a redraw never
// breaks a click followed by a double click. Built from DOM nodes only.
import type { Match } from '../src/shared/protocol.ts'
import { locationParts, rowSegments, statusText, type ListState } from '../src/shared/results.ts'

export type ResultsList = {
  /** Draws a state; `done` with coincidencias replaces the rows. */
  show: (state: ListState) => void
  /** The coincidencias drawn now, in row order. */
  matches: () => readonly Match[]
  /** The list container (rows are its children, with `data-index`). */
  element: HTMLElement
  /** Marks a row as selected (-1 = none) and scrolls it into view. */
  select: (index: number) => void
  /** The row index under a click target, or -1. */
  indexAt: (target: EventTarget | null) => number
}

function rowFor(match: Match, index: number): HTMLDivElement {
  const row = document.createElement('div')
  row.className = 'row'
  row.setAttribute('role', 'option')
  row.dataset.index = String(index)

  const text = document.createElement('span')
  text.className = 'text'
  for (const seg of rowSegments(match)) {
    if (seg.hit) {
      const mark = document.createElement('mark')
      mark.textContent = seg.text
      text.append(mark)
    } else {
      text.append(document.createTextNode(seg.text))
    }
  }

  const where = locationParts(match)
  const loc = document.createElement('span')
  loc.className = 'loc'
  loc.title = `${match.path}:${match.line}`
  const folder = document.createElement('span')
  folder.className = 'folder'
  folder.textContent = where.folder
  const name = document.createElement('span')
  name.className = 'name'
  name.textContent = where.name
  const line = document.createElement('span')
  line.className = 'line'
  line.textContent = String(where.line)
  loc.append(folder, name, line)

  row.append(text, loc)
  return row
}

export function resultsList(status: HTMLElement, list: HTMLElement): ResultsList {
  let drawn: Match[] = []

  return {
    element: list,
    matches: () => drawn,
    select(index) {
      list.querySelector('.row.selected')?.classList.remove('selected')
      const row = index < 0 ? null : (list.children[index] as HTMLElement | undefined)
      row?.classList.add('selected')
      row?.scrollIntoView({ block: 'nearest' })
    },
    indexAt(target) {
      const row = target instanceof Element ? target.closest<HTMLElement>('.row') : null
      return row?.dataset.index === undefined ? -1 : Number(row.dataset.index)
    },
    show(state) {
      status.textContent = statusText(state)
      status.classList.toggle('err', state.kind === 'done' && !state.result.ok)
      status.classList.toggle('busy', state.kind === 'searching')
      // While searching, the previous rows stay until the answer arrives.
      if (state.kind === 'searching') return
      drawn = state.kind === 'done' && state.result.ok ? state.result.matches : []
      list.replaceChildren(...drawn.map(rowFor))
      list.scrollTop = 0
    }
  }
}
