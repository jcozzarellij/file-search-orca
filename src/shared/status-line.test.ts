import { assert, test } from 'orca/testing'
import { EMPTY_INPUT, type LiveInput } from './live-search.ts'
import type { Match, SearchResult } from './protocol.ts'
import { filteredOutNotice, statusLine } from './status-line.ts'

const m = (path: string, line = 1): Match => ({ path, line, column: 1, text: 'x', ranges: [[0, 1]] })
const ok = (matches: Match[], truncated = false): SearchResult => ({
  ok: true,
  matches,
  files: new Set(matches.map((x) => x.path)).size,
  total: matches.length,
  truncated
})
const input = (patch: Partial<LiveInput> = {}): LiveInput => ({ ...EMPTY_INPUT, query: 'x', ...patch })

test('without a consulta the status line is empty', () => {
  const s = statusLine({ kind: 'idle' }, { ...EMPTY_INPUT }, null)
  assert.deepEqual(s, { text: '', error: false, busy: false, filter: '', hasRows: false })
})

test('the base search running shows only the spinner', () => {
  const s = statusLine({ kind: 'searching', search: 1 }, input(), null)
  assert.equal(s.text, '')
  assert.equal(s.busy, true)
})

test('the first coincidencias of a running search show as a minimum, filtered, with the spinner', () => {
  const partial = ok([m('a.py'), m('a.py', 2), m('b.html')], true)
  const s = statusLine({ kind: 'searching', search: 1, partial }, input(), null, true)
  assert.deepEqual(s, { text: '3+ coincidencias en 2 archivos', error: false, busy: true, filter: '', hasRows: true })
  const py = statusLine({ kind: 'searching', search: 1, partial }, input({ selection: { types: ['python'], excludeMinified: true, custom: '' } }), null, true)
  assert.equal(py.text, '2+ coincidencias en 1 archivo')
  assert.equal(py.busy, true)
  // None of the checked type yet: only the spinner, the old rows stay.
  const vue = statusLine({ kind: 'searching', search: 1, partial }, input({ selection: { types: ['vue'], excludeMinified: true, custom: '' } }), null, true)
  assert.deepEqual([vue.text, vue.busy, vue.hasRows], ['', true, true])
})

test('an answered search shows the total of what the list shows', () => {
  const s = statusLine({ kind: 'done', search: 1, basePending: false, base: ok([m('a.py'), m('a.py', 2), m('b.html')]), exact: null, exactPending: false }, input(), null)
  assert.equal(s.text, '3 coincidencias en 2 archivos')
  assert.equal(s.hasRows, true)
  assert.equal(s.busy, false)
})

test('checked types narrow the total and name the filter', () => {
  const s = statusLine(
    { kind: 'done', search: 1, basePending: false, base: ok([m('a.py'), m('b.html')]), exact: null, exactPending: false },
    input({ selection: { types: ['python'], excludeMinified: true, custom: '' } }),
    { types: [{ id: 'python', files: 4 }], truncated: false }
  )
  assert.equal(s.text, '1 coincidencia en 1 archivo')
  assert.equal(s.filter, 'Filtrado por: Python')
})

test('a filtered search with nothing left says so', () => {
  const s = statusLine(
    { kind: 'done', search: 1, basePending: false, base: ok([m('b.html')]), exact: null, exactPending: false },
    input({ selection: { types: ['python'], excludeMinified: true, custom: '' } }),
    null
  )
  assert.equal(s.text, 'Sin coincidencias')
  assert.equal(s.hasRows, false)
})

test('a truncated base with a type checked stays busy until the exact search answers', () => {
  const selection = { types: ['python'], excludeMinified: true, custom: '' }
  const s = statusLine({ kind: 'done', search: 1, basePending: false, base: ok([m('a.py'), m('b.html')], true), exact: null, exactPending: true }, input({ selection }), null)
  assert.equal(s.text, '1+ coincidencias en 1 archivo')
  assert.equal(s.busy, true)
})

test('a failed search shows its error', () => {
  const s = statusLine({ kind: 'done', search: 1, basePending: false, base: { ok: false, error: 'regex inválida' }, exact: null, exactPending: false }, input(), null)
  assert.deepEqual(s, { text: 'regex inválida', error: true, busy: false, filter: '', hasRows: false })
})

test('the filter shows also without a consulta, so an empty list never misleads', () => {
  const s = statusLine({ kind: 'idle' }, { ...EMPTY_INPUT, selection: { types: ['sql'], excludeMinified: true, custom: '' } }, { types: [], truncated: false })
  assert.equal(s.filter, 'Filtrado por: SQL (sin archivos aquí)')
})

test('while searching, Expandir and Contraer todo act on the rows still on screen', () => {
  assert.equal(statusLine({ kind: 'searching', search: 1 }, input(), null, true).hasRows, true)
  assert.equal(statusLine({ kind: 'searching', search: 1 }, input(), null, false).hasRows, false)
})

test('when the filter hides every coincidencia the list says so and offers to quit the filter', () => {
  const selection = { types: ['python'], excludeMinified: true, custom: '' }
  const done = (base: SearchResult, exact: SearchResult | null = null) => ({ kind: 'done' as const, search: 1, base, exact, exactPending: false, basePending: false })
  assert.equal(filteredOutNotice(done(ok([m('b.html'), m('c.html')])), input({ selection })), 'El filtro oculta las 2 coincidencias de esta búsqueda')
  assert.equal(filteredOutNotice(done(ok([m('b.html')])), input({ selection })), 'El filtro oculta la única coincidencia de esta búsqueda')
  // Something shows, nothing was found, no filter, or still searching: no notice.
  assert.equal(filteredOutNotice(done(ok([m('a.py'), m('b.html')])), input({ selection })), null)
  assert.equal(filteredOutNotice(done(ok([])), input({ selection })), null)
  assert.equal(filteredOutNotice(done(ok([m('b.html')])), input()), null)
  assert.equal(filteredOutNotice({ kind: 'searching', search: 1 }, input({ selection })), null)
  // A truncated base: the exact search decides.
  assert.equal(filteredOutNotice({ kind: 'done', search: 1, basePending: false, base: ok([m('b.html')], true), exact: null, exactPending: true }, input({ selection })), null)
  assert.equal(filteredOutNotice(done(ok([m('b.html')], true), ok([])), input({ selection })), 'El filtro oculta las 1+ coincidencias de esta búsqueda')
})
