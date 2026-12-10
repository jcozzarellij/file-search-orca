import { assert, test } from 'orca/testing'
import type { Match } from './protocol.ts'
import { headerText, locationParts, rowSegments, statusText } from './results.ts'

const match = (over: Partial<Match> = {}): Match => ({
  path: 'docencia/views.py',
  line: 12,
  column: 5,
  text: 'x = profesor/a',
  ranges: [[4, 13]],
  ...over
})

test('the header counts coincidencias and files, in singular and plural', () => {
  assert.equal(headerText({ total: 20, files: 6, truncated: false }), '20 coincidencias en 6 archivos')
  assert.equal(headerText({ total: 1, files: 1, truncated: false }), '1 coincidencia en 1 archivo')
  assert.equal(headerText({ total: 3, files: 1, truncated: false }), '3 coincidencias en 1 archivo')
})

test('at the limit the header says 1000+', () => {
  assert.equal(headerText({ total: 1000, files: 87, truncated: true }), '1000+ coincidencias en 87 archivos')
})

test('a row is split into before, coincidencia and after', () => {
  assert.deepEqual(rowSegments(match()), [
    { text: 'x = ', hit: false },
    { text: 'profesor/', hit: true },
    { text: 'a', hit: false }
  ])
})

test('every hit of the line is highlighted, and a hit at the edges leaves no empty part', () => {
  assert.deepEqual(rowSegments(match({ text: 'ab ab', ranges: [[0, 2], [3, 5]] })), [
    { text: 'ab', hit: true },
    { text: ' ', hit: false },
    { text: 'ab', hit: true }
  ])
})

test('the indentation of a row is dropped, keeping the hit in place', () => {
  assert.deepEqual(rowSegments(match({ text: '\t    return x', ranges: [[12, 13]] })), [
    { text: 'return ', hit: false },
    { text: 'x', hit: true }
  ])
})

test('the right column shows folder, file name and line', () => {
  assert.deepEqual(locationParts(match()), { folder: 'docencia', name: 'views.py', line: 12 })
  assert.deepEqual(locationParts(match({ path: 'urls.py', line: 3 })), { folder: '', name: 'urls.py', line: 3 })
  assert.deepEqual(locationParts(match({ path: 'a/b ñ/c.html' })), { folder: 'a/b ñ', name: 'c.html', line: 12 })
})

test('the list status: nothing for an empty consulta, Buscando…, Sin coincidencias, the header or the error', () => {
  assert.equal(statusText({ kind: 'idle' }), '')
  assert.equal(statusText({ kind: 'searching' }), 'Buscando…')
  assert.equal(statusText({ kind: 'done', result: { ok: true, matches: [], files: 0, total: 0, truncated: false } }), 'Sin coincidencias')
  assert.equal(
    statusText({ kind: 'done', result: { ok: true, matches: [match()], files: 1, total: 1, truncated: false } }),
    '1 coincidencia en 1 archivo'
  )
  assert.equal(statusText({ kind: 'done', result: { ok: false, error: 'regex inválida' } }), 'regex inválida')
})
