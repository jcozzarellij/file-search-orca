// The results tree of the search tab, drawn like Orca's explorer: a file row
// (chevron, icon and colour of its tipo de archivo, name, folder, count) and
// its coincidencia rows (line number, the line in the editor's font with the
// hits highlighted). The model (grouping, collapsed files, selection,
// keyboard) is src/shared/results-tree.ts; this only draws it.
//
// Rows are keyed by `data-key` and kept between redraws: a click never
// rebuilds the row a following dblclick lands on (CODING_STANDARDS.md). Rows
// that appear animate in (shared/row-motion.ts); a collapsing file's rows
// animate out. Neither with reduced motion. Built from DOM nodes, never innerHTML with file or search text.
import { fileLook } from '../src/shared/file-types.ts'
import { splitPath } from '../src/shared/paths.ts'
import { rowSegments } from '../src/shared/results.ts'
import type { ResultsTree, TreeRow } from '../src/shared/results-tree.ts'
import { ANIMATED_ROWS, enteringRows } from '../src/shared/row-motion.ts'
import { fileIcon, iconSpan } from './icons.ts'

export type TreeView = {
  /** Draws the visible rows (the model's onRows). */
  draw: (rows: readonly TreeRow[]) => void
  /** Marks the selected row (the model's onSelect) and scrolls it into view. */
  select: (index: number) => void
  /** The next draw is a new set of results (not a file expanding or collapsing): it replaces the rows. */
  fresh: () => void
}

const LEAVE_MS = 110
/** With reduced motion the rows of a collapsing file go at once (search.html stops the animations). */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

function span(cls: string, text: string): HTMLSpanElement {
  const s = document.createElement('span')
  s.className = cls
  s.textContent = text
  return s
}

function fileRow(row: Extract<TreeRow, { kind: 'file' }>): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'row file'
  const where = splitPath(row.path)
  el.title = row.path
  el.append(iconSpan('chev', 'chevron-right', 12), fileIcon(fileLook(row.path)), span('name', where.name), span('hint', where.dir), span('count', String(row.count)))
  return el
}

function matchRow(row: Extract<TreeRow, { kind: 'match' }>): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'row match'
  const code = span('code', '')
  for (const seg of rowSegments(row.match)) {
    if (seg.hit) {
      const mark = document.createElement('mark')
      mark.textContent = seg.text
      code.append(mark)
    } else {
      code.append(document.createTextNode(seg.text))
    }
  }
  el.append(span('ln', String(row.match.line)), code)
  return el
}

/** Puts the parts of a file row that change (expanded, count) in step with the model. */
function syncFile(el: HTMLElement, row: Extract<TreeRow, { kind: 'file' }>): void {
  el.querySelector('.chev')?.classList.toggle('open', row.expanded)
  el.setAttribute('aria-expanded', String(row.expanded))
  const count = el.querySelector('.count')
  if (count && count.textContent !== String(row.count)) count.textContent = String(row.count)
}

export function treeView(list: HTMLElement, tree: ResultsTree): TreeView {
  /** Drawn rows by key. */
  let nodes = new Map<string, HTMLElement>()
  let selectedKey: string | null = null
  let freshNext = false

  const indexOf = (target: EventTarget | null): number => {
    const el = target instanceof Element ? target.closest<HTMLElement>('.row[data-key]') : null
    if (!el || el.classList.contains('leave')) return -1
    return tree.rows().findIndex((r) => r.key === el.dataset.key)
  }

  list.addEventListener('click', (e) => {
    const index = indexOf(e.target)
    if (index < 0) return
    const row = tree.rows()[index]
    // The chevron expands or collapses without moving the selection, as in Orca's explorer.
    if (row.kind === 'file' && (e.target as Element).closest('.chev')) tree.toggle(row.path)
    else tree.select(index)
  })
  list.addEventListener('dblclick', (e) => {
    if ((e.target as Element).closest('.chev')) return
    const index = indexOf(e.target)
    if (index >= 0) tree.doubleClick(index)
  })
  // A double click must not select the line's text.
  list.addEventListener('mousedown', (e) => {
    if (e.detail > 1) e.preventDefault()
  })

  return {
    draw(rows) {
      const before = new Set(nodes.keys())
      const keys = rows.map((r) => r.key)
      // New results replace the list: nothing animates out, the new rows animate in from the top.
      const replacing = freshNext || !keys.some((k) => before.has(k))
      freshNext = false
      // Only rows not drawn before animate in (a refilter keeps the rows that stay still).
      const entering = enteringRows(before, keys)
      const old = Array.from(list.children) as HTMLElement[]

      const next = new Map<string, HTMLElement>()
      const ordered: HTMLElement[] = []
      for (const row of rows) {
        let el = nodes.get(row.key)
        if (!el) {
          el = row.kind === 'file' ? fileRow(row) : matchRow(row)
          el.dataset.key = row.key
          el.setAttribute('role', 'treeitem')
        }
        if (row.kind === 'file') syncFile(el, row)
        el.classList.remove('enter', 'leave')
        el.classList.toggle('sel', row.key === selectedKey)
        el.setAttribute('aria-selected', String(row.key === selectedKey))
        const i = entering.get(row.key)
        if (i !== undefined) {
          el.style.setProperty('--i', String(i))
          void el.offsetWidth // restart the animation of a reused node
          el.classList.add('enter')
        }
        next.set(row.key, el)
        ordered.push(el)
      }

      if (!rows.length) {
        list.replaceChildren()
        nodes = next
        return
      }
      list.replaceChildren(...ordered)
      if (replacing) list.scrollTop = 0

      // A collapsing file: its rows fade out where they were (only a few, as many as animate in).
      const leaving = old.filter((el) => !el.classList.contains('leave') && el.dataset.key && !next.has(el.dataset.key))
      if (!replacing && leaving.length && leaving.length <= ANIMATED_ROWS && !reducedMotion.matches) {
        let anchor: HTMLElement | null = null
        for (const el of old) {
          if (el.dataset.key && next.has(el.dataset.key)) anchor = el
          else if (leaving.includes(el)) {
            if (anchor) anchor.after(el)
            else list.prepend(el)
            el.classList.remove('enter', 'sel')
            el.classList.add('leave')
            anchor = el
            window.setTimeout(() => el.classList.contains('leave') && el.remove(), LEAVE_MS)
          }
        }
      }
      nodes = next
    },
    fresh() {
      freshNext = true
    },
    select(index) {
      const row = tree.rows()[index]
      const key = row?.key ?? null
      if (selectedKey !== null) {
        const old = nodes.get(selectedKey)
        old?.classList.remove('sel')
        old?.setAttribute('aria-selected', 'false')
      }
      selectedKey = key
      const el = key === null ? undefined : nodes.get(key)
      el?.classList.add('sel')
      el?.setAttribute('aria-selected', 'true')
      el?.scrollIntoView({ block: 'nearest' })
    }
  }
}
