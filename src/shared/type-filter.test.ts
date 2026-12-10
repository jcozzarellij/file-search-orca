import { assert, test } from 'orca/testing'
import type { FileTypeCount, Match, SearchResult } from './protocol.ts'
import {
  FILTERED_BASE_LIMIT,
  baseLimit,
  baseMask,
  countByType,
  exactMask,
  filterLabel,
  filterMatches,
  globMatches,
  isFilterActive,
  menuCounts,
  menuTypes,
  needsExactSearch,
  pickerButton,
  shownResult,
  type TypeSelection,
  type WorkspaceTypes
} from './type-filter.ts'

const sel = (patch: Partial<TypeSelection> = {}): TypeSelection => ({ types: [], excludeMinified: true, custom: '', ...patch })
const m = (path: string, line = 1): Match => ({ path, line, column: 1, text: 'x', ranges: [[0, 1]] })
const ok = (matches: Match[], truncated = false): SearchResult => ({
  ok: true,
  matches,
  files: new Set(matches.map((x) => x.path)).size,
  total: matches.length,
  truncated
})

const ws = (types: FileTypeCount[], truncated = false): WorkspaceTypes => ({ types, truncated })

const BASE = [m('a/views.py'), m('a/views.py', 9), m('a/urls.py'), m('t/listado.html'), m('src/App.vue'), m('LICENSE'), m('static/app.js')]

test('the base search gets only the negative globs: excluir minificados and the ! of Personalizada', () => {
  assert.deepEqual(baseMask(sel()), ['!*.min.*'])
  assert.deepEqual(baseMask(sel({ excludeMinified: false })), null)
  assert.deepEqual(baseMask(sel({ types: ['python'], custom: '*.vue, !tests/*' })), ['!*.min.*', '!tests/*'])
})

test('with a positive filter the base only counts the menu: it stops at FILTERED_BASE_LIMIT, the exact search shows the list', () => {
  assert.equal(FILTERED_BASE_LIMIT, 200)
  assert.equal(baseLimit(sel()), null)
  assert.equal(baseLimit(sel({ custom: '!tests/*' })), null)
  assert.equal(baseLimit(sel({ types: ['python'] })), 200)
  assert.equal(baseLimit(sel({ custom: '*.vue' })), 200)
})

test('with a positive filter the list is the exact search as soon as it answers, before the base', () => {
  const exact = ok([m('a/views.py')])
  assert.deepEqual(shownResult(null, exact, sel({ types: ['python'] })), { ...exact, pending: false })
  // Nothing answered yet: an empty list that waits.
  assert.deepEqual(shownResult(null, null, sel({ types: ['python'] })), { ok: true, matches: [], files: 0, total: 0, truncated: false, pending: true })
  // A complete base is the list, filtered, whatever the exact search said.
  const fromBase = shownResult(ok(BASE), ok([]), sel({ types: ['python'] }))
  assert.equal(fromBase.ok && fromBase.total, 3)
  // No counts for the menu until the base answers.
  assert.equal(menuCounts(null, exact, sel({ types: ['python'] })), null)
})

test('the tab keeps the coincidencias of the checked types and of the positive Personalizada globs', () => {
  const paths = (s: TypeSelection) => filterMatches(BASE, s).map((x) => `${x.path}:${x.line}`)
  assert.equal(filterMatches(BASE, sel()).length, BASE.length)
  assert.deepEqual(paths(sel({ types: ['python'] })), ['a/views.py:1', 'a/views.py:9', 'a/urls.py:1'])
  assert.deepEqual(paths(sel({ types: ['python'], custom: '*.vue' })), ['a/views.py:1', 'a/views.py:9', 'a/urls.py:1', 'src/App.vue:1'])
  assert.deepEqual(paths(sel({ custom: 'urls.py' })), ['a/urls.py:1'])
  // Only negatives in Personalizada: ripgrep already applied them, the tab keeps everything.
  assert.equal(filterMatches(BASE, sel({ custom: '!*.py' })).length, BASE.length)
})

test('Personalizada globs follow ripgrep: no slash matches the file name, a slash matches from the root', () => {
  assert.equal(globMatches('*.py', 'a/b/c.py'), true)
  assert.equal(globMatches('a/*.py', 'a/c.py'), true)
  assert.equal(globMatches('a/*.py', 'x/a/c.py'), false)
  assert.equal(globMatches('/a/*.py', 'a/c.py'), true)
  assert.equal(globMatches('a/*.py', 'a/b/c.py'), false)
  assert.equal(globMatches('**/tests/*.py', 'x/y/tests/t.py'), true)
  assert.equal(globMatches('docencia/**', 'docencia/a/b.html'), true)
  assert.equal(globMatches('*.{js,ts}', 'x.ts'), true)
  assert.equal(globMatches('?.py', 'a.py'), true)
  assert.equal(globMatches('[ab].py', 'c.py'), false)
  assert.equal(globMatches('[!ab].py', 'c.py'), true)
  assert.equal(globMatches('*.PY', 'a.py'), false)
  assert.equal(globMatches('a+b(1).py', 'a+b(1).py'), true)
})

test('coincidencias are counted by type; files without type count for no type', () => {
  assert.deepEqual(Object.fromEntries(countByType(BASE)), { python: 3, html: 1, '.vue': 1, javascript: 1 })
})

test('a second, exact search is needed only when the base is truncated and there is a positive filter', () => {
  assert.equal(needsExactSearch(ok(BASE, true), sel({ types: ['python'] })), true)
  assert.equal(needsExactSearch(ok(BASE, true), sel({ custom: '*.vue' })), true)
  assert.equal(needsExactSearch(ok(BASE, false), sel({ types: ['python'] })), false)
  assert.equal(needsExactSearch(ok(BASE, true), sel({ custom: '!*.vue' })), false)
  assert.equal(needsExactSearch({ ok: false, error: 'x' }, sel({ types: ['python'] })), false)
})

test('the exact search passes types and positive globs to ripgrep, negatives last so they still win', () => {
  assert.deepEqual(exactMask(sel({ types: ['python'], custom: '*.vue, !tests/*' })), ['*.[pP][yY]', '*.[pP][yY][iI]', '*.vue', '!*.min.*', '!tests/*'])
})

test('a complete base is shown filtered, with its own totals', () => {
  const shown = shownResult(ok(BASE), null, sel({ types: ['python'] }))
  assert.deepEqual(shown, { ok: true, matches: BASE.slice(0, 3), files: 2, total: 3, truncated: false, pending: false })
})

test('a truncated base with a filter is shown filtered as a minimum while the exact search runs, then the exact one', () => {
  const s = sel({ types: ['python'] })
  const waiting = shownResult(ok(BASE, true), null, s)
  assert.equal(waiting.ok && waiting.pending, true)
  assert.equal(waiting.ok && waiting.truncated, true)
  assert.equal(waiting.ok && waiting.total, 3)
  const exact = ok([m('a/urls.py'), m('a/views.py'), m('b/x.py')])
  assert.deepEqual(shownResult(ok(BASE, true), exact, s), { ...exact, pending: false })
})

test('a truncated base without a positive filter is shown as is, truncated', () => {
  const shown = shownResult(ok(BASE, true), null, sel())
  assert.equal(shown.ok && shown.total, BASE.length)
  assert.equal(shown.ok && shown.truncated, true)
  assert.equal(shown.ok && shown.pending, false)
})

test('a failed base or a failed exact search is shown as the failure', () => {
  assert.deepEqual(shownResult({ ok: false, error: 'mal' }, null, sel()), { ok: false, error: 'mal' })
  assert.deepEqual(shownResult(ok(BASE, true), { ok: false, error: 'cancelada' }, sel({ types: ['python'] })), { ok: false, error: 'cancelada' })
})

test('menu counts are exact from a complete base, and minimums («≥ N») from a truncated one', () => {
  assert.deepEqual(menuCounts(ok(BASE), null, sel())!.get('python'), { count: 3, atLeast: false })
  assert.deepEqual(menuCounts(ok(BASE, true), null, sel())!.get('python'), { count: 3, atLeast: true })
  assert.deepEqual(menuCounts(ok(BASE), null, sel())!.get('sql'), { count: 0, atLeast: false })
})

test('with a truncated base, the checked types take their count from the exact search', () => {
  const exact = ok([m('a.py'), m('b.py'), m('c.py'), m('d.py'), m('e.vue')])
  const counts = menuCounts(ok(BASE, true), exact, sel({ types: ['python'] }))
  assert.deepEqual(counts!.get('python'), { count: 4, atLeast: false })
  assert.deepEqual(counts!.get('html'), { count: 1, atLeast: true })
  // The exact search truncated too: still a minimum.
  assert.deepEqual(menuCounts(ok(BASE, true), ok([m('a.py')], true), sel({ types: ['python'] }))!.get('python'), { count: 1, atLeast: true })
})

test('the menu lists the workspace types by files, and the checked ones missing from it after them', () => {
  const rows = menuTypes({
    workspace: ws([{ id: 'python', files: 40 }, { id: '.vue', files: 3 }]),
    selection: sel({ types: ['sql'] }),
    counts: null
  })
  assert.deepEqual(rows.map((r) => [r.type.id, r.files, r.count, r.checked, r.dimmed]), [
    ['python', 40, '40', false, false],
    ['.vue', 3, '3', false, false],
    ['sql', 0, '0', true, false]
  ])
})

test('before fileTypes answers the menu shows the known groups without numbers', () => {
  const rows = menuTypes({ workspace: null, selection: sel({ types: ['.vue'] }), counts: null })
  assert.deepEqual(rows.slice(0, 2).map((r) => [r.type.id, r.files, r.count]), [['python', null, null], ['html', null, null]])
  assert.equal(rows.length, 9)
  assert.equal(rows[8].type.id, '.vue')
  assert.equal(rows[8].checked, true)
})

test('with a consulta the menu shows coincidencias per type, dimming the types with none', () => {
  const counts = menuCounts(ok(BASE), null, sel())
  const rows = menuTypes({ workspace: ws([{ id: 'python', files: 40 }, { id: 'sql', files: 2 }]), selection: sel(), counts })
  assert.deepEqual(rows.map((r) => [r.type.id, r.count, r.dimmed]), [['python', '3', false], ['sql', '0', true]])
})

test('with a truncated base a type with none yet is a minimum («≥ 0»), not dimmed', () => {
  const counts = menuCounts(ok(BASE, true), null, sel())
  const rows = menuTypes({ workspace: ws([{ id: 'python', files: 40 }, { id: 'sql', files: 2 }]), selection: sel(), counts })
  assert.deepEqual(rows.map((r) => [r.type.id, r.count, r.dimmed]), [['python', '≥ 3', false], ['sql', '≥ 0', false]])
})

test('when fileTypes cut its list a checked type missing from it has an unknown file count', () => {
  const rows = menuTypes({ workspace: ws([{ id: 'python', files: 40 }], true), selection: sel({ types: ['sql'] }), counts: null })
  assert.deepEqual(rows.map((r) => [r.type.id, r.files, r.count]), [['python', 40, '40'], ['sql', null, null]])
})

test('the filter is active with checked types or a positive or negative Personalizada, not with excluir minificados', () => {
  assert.equal(isFilterActive(sel()), false)
  assert.equal(isFilterActive(sel({ excludeMinified: false })), false)
  assert.equal(isFilterActive(sel({ types: ['python'] })), true)
  assert.equal(isFilterActive(sel({ custom: '!tests/*' })), true)
  assert.equal(isFilterActive(sel({ custom: ' , ' })), false)
})

test('the selector button: Todos, the first type with +N, or the Personalizada text', () => {
  assert.deepEqual(pickerButton(sel()), { kind: 'all', text: 'Todos', tooltip: 'Todos los archivos' })
  const types = pickerButton(sel({ types: ['python', 'html', '.vue'] }))
  assert.equal(types.kind, 'types')
  assert.equal(types.kind === 'types' && types.first.id, 'python')
  assert.equal(types.text, '.py +2')
  assert.equal(types.tooltip, 'Python, HTML, .vue')
  assert.equal(pickerButton(sel({ types: ['Dockerfile'] })).text, 'Dockerfile')
  const custom = pickerButton(sel({ custom: '*.vue, !tests/*' }))
  assert.equal(custom.kind, 'custom')
  assert.equal(custom.text, '*.vue, !tests/*')
  assert.equal(pickerButton(sel({ types: ['python'], custom: '*.vue' })).tooltip, 'Python, *.vue')
})

test('the status line says what filters, and which checked types have no files here', () => {
  assert.equal(filterLabel(sel(), null), '')
  assert.equal(filterLabel(sel({ types: ['python', 'html'] }), null), 'Filtrado por: Python, HTML')
  assert.equal(
    filterLabel(sel({ types: ['python', 'html'] }), ws([{ id: 'html', files: 3 }])),
    'Filtrado por: Python (sin archivos aquí), HTML'
  )
  assert.equal(filterLabel(sel({ types: ['python'], custom: '*.vue, !tests/*' }), ws([{ id: 'python', files: 1 }])), 'Filtrado por: Python, *.vue, !tests/*')
})

test('when fileTypes cut its list no checked type is marked as missing', () => {
  assert.equal(filterLabel(sel({ types: ['python', 'html'] }), ws([{ id: 'html', files: 3 }], true)), 'Filtrado por: Python, HTML')
})
