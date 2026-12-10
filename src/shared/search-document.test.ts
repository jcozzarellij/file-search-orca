import { assert, test } from 'orca/testing'
import { initialSearchDocument, readSearchDocument } from './search-document.ts'

test('a search document reads back as written, and anything else reads as null', () => {
  const doc = initialSearchDocument(null, 'año ñandú', 42)
  assert.deepEqual(readSearchDocument(JSON.stringify(doc)), {
    version: 1, query: 'año ñandú', caseSensitive: false, wholeWord: false, regex: false,
    mask: { enabled: false, text: '' }, openedAt: 42
  })
  assert.equal(readSearchDocument(''), null)
  assert.equal(readSearchDocument('{"version":2}'), null)
})

test('a new open keeps modes and mask, and a blank selection keeps the previous consulta', () => {
  const previous = { version: 1 as const, query: 'profesor/', caseSensitive: true, wholeWord: false, regex: true, mask: { enabled: true, text: '*.py' }, openedAt: 1 }
  const next = initialSearchDocument(previous, '   ', 2)
  assert.equal(next.query, 'profesor/')
  assert.equal(next.caseSensitive, true)
  assert.deepEqual(next.mask, { enabled: true, text: '*.py' })
  assert.equal(next.openedAt, 2)
})
