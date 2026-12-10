import { assert, test } from 'orca/testing'
import { initialSearchDocument, queryOnOpen, readSearchDocument } from './search-document.ts'

test('a search document reads back as written, and anything else reads as null', () => {
  const doc = initialSearchDocument(null, 'año ñandú', 42)
  assert.deepEqual(readSearchDocument(JSON.stringify(doc)), {
    version: 1, query: 'año ñandú', caseSensitive: false, wholeWord: false, regex: false, openedAt: 42
  })
  assert.equal(readSearchDocument(''), null)
  assert.equal(readSearchDocument('{"version":2}'), null)
})

test('an old document with a máscara reads without it: the filter lives in orca.storage', () => {
  const old = '{"version":1,"query":"x","caseSensitive":true,"wholeWord":false,"regex":false,"mask":{"enabled":true,"text":"*.py"},"openedAt":3}'
  assert.deepEqual(readSearchDocument(old), { version: 1, query: 'x', caseSensitive: true, wholeWord: false, regex: false, openedAt: 3 })
})

test('a new open keeps the modes, and without a selection carries no consulta', () => {
  const previous = { version: 1 as const, query: 'profesor/', caseSensitive: true, wholeWord: false, regex: true, openedAt: 1 }
  const next = initialSearchDocument(previous, '   ', 2)
  assert.equal(next.query, '')
  assert.equal(next.caseSensitive, true)
  assert.equal(next.regex, true)
  assert.equal(next.openedAt, 2)
  assert.equal(initialSearchDocument(previous, 'listado.html', 3).query, 'listado.html')
})

test('a second Ctrl+Shift+F without a selection keeps what the field holds', () => {
  assert.equal(queryOnOpen({ query: '' }, { firstOpen: false, lastQuery: 'viejo' }), null)
})

test('a selected text replaces the consulta, on the first open and on later ones', () => {
  assert.equal(queryOnOpen({ query: 'ProfesorView' }, { firstOpen: false, lastQuery: 'viejo' }), 'ProfesorView')
  assert.equal(queryOnOpen({ query: 'ProfesorView' }, { firstOpen: true, lastQuery: 'viejo' }), 'ProfesorView')
})

test('a tab opened again without a selection starts with the last consulta', () => {
  assert.equal(queryOnOpen({ query: '' }, { firstOpen: true, lastQuery: 'profesor/' }), 'profesor/')
  assert.equal(queryOnOpen({ query: '' }, { firstOpen: true, lastQuery: '' }), '')
})
