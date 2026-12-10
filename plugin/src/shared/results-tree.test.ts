import { assert, test } from 'orca/testing'
import type { Match } from './protocol.ts'
import { EXPANDED_FILES_LIMIT, createResultsTree, type TreeRow } from './results-tree.ts'

const m = (path: string, line: number): Match => ({ path, line, column: 1, text: 'x', ranges: [[0, 1]] })

/** A tree whose events are recorded. */
function harness() {
  const opened: Match[] = []
  const selections: { index: number; preview: Match | null }[] = []
  let redraws = 0
  const tree = createResultsTree({
    onRows: () => redraws++,
    onSelect: (index, _row, preview) => selections.push({ index, preview }),
    onOpen: (match) => opened.push(match)
  })
  return { tree, opened, selections, redraws: () => redraws }
}

/** The visible rows as short strings: `views.py (2)` and `  12`. */
const view = (rows: readonly TreeRow[]) =>
  rows.map((r) => (r.kind === 'file' ? `${r.expanded ? 'v' : '>'} ${r.path} (${r.count})` : `  ${r.match.line}`))

const isExpanded = (r: TreeRow) => r.kind === 'file' && r.expanded

const MATCHES = [m('b/urls.py', 3), m('a/views.py', 12), m('a/views.py', 40), m('c/listado.html', 7)]

test('coincidencias are grouped by file in path order, expanded, with the first coincidencia selected', () => {
  const { tree, selections } = harness()
  tree.setMatches(MATCHES)
  assert.deepEqual(view(tree.rows()), ['v a/views.py (2)', '  12', '  40', 'v b/urls.py (1)', '  3', 'v c/listado.html (1)', '  7'])
  assert.equal(tree.selectedIndex(), 1)
  assert.deepEqual(selections.at(-1), { index: 1, preview: m('a/views.py', 12) })
})

test('rows carry stable keys for the DOM (data-key)', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  const keys = tree.rows().map((r) => r.key)
  assert.equal(new Set(keys).size, keys.length)
  tree.collapseAll()
  tree.expandAll()
  assert.deepEqual(tree.rows().map((r) => r.key), keys)
})

test('with more than 50 files only the first one starts expanded', () => {
  const { tree } = harness()
  const many = Array.from({ length: EXPANDED_FILES_LIMIT + 1 }, (_, i) => m(`f${String(i).padStart(3, '0')}.py`, 1))
  tree.setMatches(many)
  const rows = tree.rows()
  assert.equal(rows.length, EXPANDED_FILES_LIMIT + 2)
  assert.deepEqual(view(rows.slice(0, 3)), ['v f000.py (1)', '  1', '> f001.py (1)'])
  assert.equal(tree.selectedIndex(), 1)
  const fifty = harness()
  fifty.tree.setMatches(many.slice(0, EXPANDED_FILES_LIMIT))
  assert.equal(fifty.tree.rows().length, EXPANDED_FILES_LIMIT * 2)
})

test('no coincidencias: no rows and nothing selected', () => {
  const { tree, selections } = harness()
  tree.setMatches([])
  assert.deepEqual(tree.rows(), [])
  assert.equal(tree.selectedIndex(), -1)
  assert.deepEqual(selections.at(-1), { index: -1, preview: null })
})

test('↑ and ↓ walk the visible rows, files and coincidencias, and stop at both ends', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  assert.equal(tree.handleKey({ key: 'ArrowUp' }), true)
  assert.equal(tree.selectedIndex(), 0)
  tree.handleKey({ key: 'ArrowUp' })
  assert.equal(tree.selectedIndex(), 0)
  for (let i = 0; i < 10; i++) tree.handleKey({ key: 'ArrowDown' })
  assert.equal(tree.selectedIndex(), 6)
})

test('a file row shows its first coincidencia in the Vista previa', () => {
  const { tree, selections } = harness()
  tree.setMatches(MATCHES)
  tree.handleKey({ key: 'ArrowDown' })
  tree.handleKey({ key: 'ArrowDown' })
  assert.deepEqual(selections.at(-1), { index: 3, preview: m('b/urls.py', 3) })
  assert.deepEqual(tree.previewMatch(), m('b/urls.py', 3))
})

test('← on a coincidencia goes up to its file; ← on an expanded file collapses it', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  tree.handleKey({ key: 'ArrowDown' }) // 40
  tree.handleKey({ key: 'ArrowLeft' })
  assert.equal(tree.selectedIndex(), 0)
  tree.handleKey({ key: 'ArrowLeft' })
  assert.deepEqual(view(tree.rows()).slice(0, 2), ['> a/views.py (2)', 'v b/urls.py (1)'])
  assert.equal(tree.selectedIndex(), 0)
})

test('→ on a collapsed file expands it; → on an expanded file goes down to its first coincidencia', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  tree.collapseAll()
  tree.select(1) // b/urls.py
  tree.handleKey({ key: 'ArrowRight' })
  assert.deepEqual(view(tree.rows()), ['> a/views.py (2)', 'v b/urls.py (1)', '  3', '> c/listado.html (1)'])
  assert.equal(tree.selectedIndex(), 1)
  tree.handleKey({ key: 'ArrowRight' })
  assert.equal(tree.selectedIndex(), 2)
})

test('Enter on a coincidencia opens it; Enter on a file expands or collapses it', () => {
  const { tree, opened } = harness()
  tree.setMatches(MATCHES)
  assert.equal(tree.handleKey({ key: 'Enter' }), true)
  assert.deepEqual(opened, [m('a/views.py', 12)])
  tree.select(0)
  tree.handleKey({ key: 'Enter' })
  assert.equal(isExpanded(tree.rows()[0]), false)
  tree.handleKey({ key: 'Enter' })
  assert.equal(isExpanded(tree.rows()[0]), true)
  assert.equal(opened.length, 1)
})

test('in the consulta field ↑ ↓ and Enter work, ← and → are left to the text', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  assert.equal(tree.handleKey({ key: 'ArrowLeft', origin: 'field' }), false)
  assert.equal(tree.handleKey({ key: 'ArrowRight', origin: 'field' }), false)
  assert.equal(tree.handleKey({ key: 'ArrowRight', origin: 'field', caret: 'middle' }), false)
  assert.equal(tree.handleKey({ key: 'ArrowLeft', origin: 'field', caret: 'end' }), false)
  assert.equal(tree.handleKey({ key: 'ArrowRight', origin: 'field', caret: 'start' }), false)
  assert.equal(tree.handleKey({ key: 'ArrowDown', origin: 'field' }), true)
  assert.equal(tree.selectedIndex(), 2)
  assert.equal(tree.handleKey({ key: 'ArrowDown', origin: 'other' }), false)
  assert.equal(tree.handleKey({ key: 'Enter', ctrlKey: true }), false)
  assert.equal(tree.handleKey({ key: 'Escape' }), false)
})

test('in the consulta field → and ← move in the tree when the cursor is at the end or the start of the text', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  assert.equal(tree.handleKey({ key: 'ArrowLeft', origin: 'field', caret: 'start' }), true)
  assert.equal(tree.selectedIndex(), 0) // from the coincidencia up to its file
  assert.equal(tree.handleKey({ key: 'ArrowLeft', origin: 'field', caret: 'both' }), true)
  assert.equal(isExpanded(tree.rows()[0]), false)
  assert.equal(tree.handleKey({ key: 'ArrowRight', origin: 'field', caret: 'end' }), true)
  assert.equal(isExpanded(tree.rows()[0]), true)
})

test('collapsing the file of the selected coincidencia selects the file row', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  tree.select(4)
  tree.collapseAll()
  assert.deepEqual(view(tree.rows()), ['> a/views.py (2)', '> b/urls.py (1)', '> c/listado.html (1)'])
  assert.equal(tree.selectedIndex(), 1)
  tree.expandAll()
  assert.equal(tree.selectedIndex(), 3)
})

test('toggle expands or collapses one file and keeps the selected row selected', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  tree.select(4) // b/urls.py: 3
  tree.toggle('a/views.py')
  assert.deepEqual(view(tree.rows()).slice(0, 3), ['> a/views.py (2)', 'v b/urls.py (1)', '  3'])
  assert.equal(tree.selectedIndex(), 2)
})

test('a click selects the row; a double click opens a coincidencia or toggles a file', () => {
  const { tree, opened } = harness()
  tree.setMatches(MATCHES)
  tree.select(2)
  assert.equal(tree.selectedIndex(), 2)
  tree.doubleClick(4)
  assert.equal(tree.selectedIndex(), 4)
  assert.deepEqual(opened, [m('b/urls.py', 3)])
  tree.doubleClick(3)
  assert.equal(isExpanded(tree.rows()[3]), false)
  tree.select(99)
  assert.equal(tree.selectedIndex(), 3)
})

test('collapse and expand redraw the rows; a selection change alone does not', () => {
  const { tree, redraws } = harness()
  tree.setMatches(MATCHES)
  const before = redraws()
  tree.handleKey({ key: 'ArrowDown' })
  assert.equal(redraws(), before)
  tree.collapseAll()
  assert.equal(redraws(), before + 1)
})

test('a refilter keeps the collapsed files and the selected coincidencia while it stays', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  tree.toggle('a/views.py')
  tree.select(2) // b/urls.py: 3
  tree.setMatches(MATCHES.filter((x) => x.path !== 'c/listado.html'), { keep: true })
  assert.deepEqual(view(tree.rows()), ['> a/views.py (2)', 'v b/urls.py (1)', '  3'])
  assert.equal(tree.selectedIndex(), 2)
})

test('a refilter that hides the selected coincidencia selects the first one', () => {
  const { tree } = harness()
  tree.setMatches(MATCHES)
  tree.select(6) // c/listado.html: 7
  tree.setMatches(MATCHES.filter((x) => x.path !== 'c/listado.html'), { keep: true })
  assert.equal(tree.selectedIndex(), 1)
})
