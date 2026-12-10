// The results tree of the search tab: coincidencias grouped by file (like
// Orca's explorer), which files are collapsed, the visible rows, the selected
// row and the keyboard. Pure: no DOM; the frame draws `rows()` and feeds it
// key events and row indexes. Replaces the flat list's selection.ts.
//
// Keyboard (handleKey):
// - ↑/↓ walk the visible rows, file and coincidencia rows alike;
// - → expands a collapsed file, or goes down to the first coincidencia of an expanded one;
// - ← collapses an expanded file, or goes up from a coincidencia to its file;
// - Enter opens a coincidencia (onOpen) and expands or collapses a file.
// From the consulta field ↑ ↓ and Enter count; → only with the text cursor at
// the end and ← only at the start, with no text selected (else they move the cursor).
import type { Match } from './protocol.ts'

/** With more files than this, new results start collapsed except the first file. */
export const EXPANDED_FILES_LIMIT = 50

/**
 * Where a key was pressed: the consulta field, the list (or nothing focused),
 * or another control (a menu, a button), where no key counts.
 */
export type KeyOrigin = 'field' | 'list' | 'other'

/**
 * Where the text cursor of the consulta field is, with no text selected:
 * `both` when the field is empty; `middle` also when text is selected.
 */
export type Caret = 'start' | 'end' | 'both' | 'middle'

export type TreeKey = {
  key: string
  /** Default 'list'. */
  origin?: KeyOrigin
  /** From the field: where its text cursor is (default 'middle'). */
  caret?: Caret
  ctrlKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

/** A visible row. `key` is stable while the results stay (use it as the DOM row's data-key). */
export type TreeRow =
  | {
      kind: 'file'
      key: string
      /** Relative to the workspace root, with `/`. */
      path: string
      /** Coincidencias in the file. */
      count: number
      expanded: boolean
    }
  | {
      kind: 'match'
      key: string
      match: Match
    }

export type ResultsTreeHandlers = {
  /** The visible rows changed (new results, a file expanded or collapsed): draw `rows()` again. */
  onRows: (rows: readonly TreeRow[]) => void
  /**
   * The selected row changed (-1 and null when none). `preview` is the
   * coincidencia for the Vista previa: the row's, or a file row's first one.
   */
  onSelect: (index: number, row: TreeRow | null, preview: Match | null) => void
  /** Enter or double click on a coincidencia: open it. */
  onOpen: (match: Match) => void
}

export type ResultsTree = {
  /**
   * New results: grouped by file, expanded (see EXPANDED_FILES_LIMIT), first
   * coincidencia selected. With `keep` (the same search refiltered by the
   * selector de tipos) the collapsed files stay collapsed and the selected row
   * stays selected while it is still there.
   */
  setMatches: (matches: readonly Match[], options?: { keep?: boolean }) => void
  /** The visible rows, in order. */
  rows: () => readonly TreeRow[]
  /** The selected row's index in rows(), -1 when none. */
  selectedIndex: () => number
  /** The coincidencia the Vista previa shows (see onSelect), null when none. */
  previewMatch: () => Match | null
  /** Selects a visible row (a click); an index out of range does nothing. */
  select: (index: number) => void
  /** Double click: selects the row, then opens a coincidencia or toggles a file. */
  doubleClick: (index: number) => void
  /** Expands or collapses one file (a click on its chevron). */
  toggle: (path: string) => void
  /** «Expandir todo». */
  expandAll: () => void
  /** «Contraer todo»: a selected coincidencia hands the selection to its file. */
  collapseAll: () => void
  /** True when the key was used (the caller then prevents its default). */
  handleKey: (e: TreeKey) => boolean
}

type FileGroup = { path: string; matches: Match[] }

const fileKey = (path: string) => `f:${path}`
const matchKey = (m: Match) => `m:${m.line}:${m.column}:${m.path}`

export function createResultsTree(handlers: ResultsTreeHandlers): ResultsTree {
  let files: FileGroup[] = []
  const collapsed = new Set<string>()
  let rows: TreeRow[] = []
  /** The selected row by key, so it survives a rebuild of the rows. */
  let selectedKey: string | null = null

  const indexOfKey = (key: string | null) => (key === null ? -1 : rows.findIndex((r) => r.key === key))
  const fileOf = (path: string) => files.find((f) => f.path === path) ?? null

  const preview = (row: TreeRow | null): Match | null =>
    !row ? null : row.kind === 'match' ? row.match : fileOf(row.path)?.matches[0] ?? null

  const notifySelect = () => {
    const index = indexOfKey(selectedKey)
    const row = rows[index] ?? null
    handlers.onSelect(index, row, preview(row))
  }

  const rebuild = () => {
    rows = []
    for (const f of files) {
      const expanded = !collapsed.has(f.path)
      rows.push({ kind: 'file', key: fileKey(f.path), path: f.path, count: f.matches.length, expanded })
      if (expanded) for (const m of f.matches) rows.push({ kind: 'match', key: matchKey(m), match: m })
    }
    handlers.onRows(rows)
  }

  const selectIndex = (index: number) => {
    const row = rows[index]
    if (!row || row.key === selectedKey) return
    selectedKey = row.key
    notifySelect()
  }

  /** A selected coincidencia of a file about to collapse hands the selection to the file row. */
  const keepSelectionVisible = () => {
    const row = rows[indexOfKey(selectedKey)]
    if (row?.kind === 'match' && collapsed.has(row.match.path)) selectedKey = fileKey(row.match.path)
  }

  const setCollapsed = (paths: Iterable<string>, collapse: boolean) => {
    const before = indexOfKey(selectedKey)
    const beforeKey = selectedKey
    for (const p of paths) {
      if (collapse) collapsed.add(p)
      else collapsed.delete(p)
    }
    keepSelectionVisible()
    rebuild()
    if (selectedKey !== beforeKey || indexOfKey(selectedKey) !== before) notifySelect()
  }

  const toggle = (path: string) => {
    if (!fileOf(path)) return
    setCollapsed([path], !collapsed.has(path))
  }

  const activate = (row: TreeRow) => {
    if (row.kind === 'match') handlers.onOpen(row.match)
    else toggle(row.path)
  }

  return {
    setMatches(matches, options) {
      const byPath = new Map<string, Match[]>()
      for (const m of matches) {
        const list = byPath.get(m.path)
        if (list) list.push(m)
        else byPath.set(m.path, [m])
      }
      files = [...byPath]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([path, ms]) => ({ path, matches: ms }))
      const first = files[0]?.matches[0]
      const firstKey = first ? matchKey(first) : null
      if (options?.keep) {
        for (const p of [...collapsed]) if (!fileOf(p)) collapsed.delete(p)
        rebuild()
        if (indexOfKey(selectedKey) < 0) selectedKey = indexOfKey(firstKey) >= 0 ? firstKey : rows[0]?.key ?? null
      } else {
        collapsed.clear()
        if (files.length > EXPANDED_FILES_LIMIT) for (const f of files.slice(1)) collapsed.add(f.path)
        selectedKey = firstKey
        rebuild()
      }
      notifySelect()
    },
    rows: () => rows,
    selectedIndex: () => indexOfKey(selectedKey),
    previewMatch: () => preview(rows[indexOfKey(selectedKey)] ?? null),
    select: selectIndex,
    doubleClick(index) {
      const row = rows[index]
      if (!row) return
      selectIndex(index)
      activate(row)
    },
    toggle,
    expandAll: () => setCollapsed(files.map((f) => f.path), false),
    collapseAll: () => setCollapsed(files.map((f) => f.path), true),
    handleKey(e) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false
      const origin = e.origin ?? 'list'
      if (origin === 'other') return false
      const index = indexOfKey(selectedKey)
      const row = rows[index]
      const caret = e.caret ?? 'middle'
      const treeArrow = (edge: 'start' | 'end') => origin === 'list' || caret === edge || caret === 'both'
      switch (e.key) {
        case 'ArrowDown':
          if (!rows.length) return false
          selectIndex(Math.min(index + 1, rows.length - 1))
          return true
        case 'ArrowUp':
          if (!rows.length) return false
          selectIndex(Math.max(index - 1, 0))
          return true
        case 'ArrowRight':
          if (!treeArrow('end') || !row) return false
          if (row.kind === 'file') {
            if (!row.expanded) toggle(row.path)
            else selectIndex(index + 1)
          }
          return true
        case 'ArrowLeft':
          if (!treeArrow('start') || !row) return false
          if (row.kind === 'match') selectIndex(indexOfKey(fileKey(row.match.path)))
          else if (row.expanded) toggle(row.path)
          return true
        case 'Enter':
          if (!row) return false
          activate(row)
          return true
        default:
          return false
      }
    }
  }
}
