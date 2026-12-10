import { assert, test } from 'orca/testing'
import { CHUNK, edgeReached, initialRequest, mergeChunk, moreRequest, type PreviewWindow } from './preview-window.ts'

test('the first request centres the line', () => {
  const r = initialRequest('a/b.py', 50)
  assert.equal(r.path, 'a/b.py')
  assert.equal(r.line, 50)
  assert.equal(r.before, r.after)
  assert.ok(r.before > 0)
})

test('mergeChunk grows the window downwards and upwards, tracking the edges', () => {
  let w: PreviewWindow = { first: 10, last: 12, atStart: false, atEnd: false }
  w = mergeChunk(w, { first: 13, lines: ['a', 'b'], atStart: false, atEnd: true })
  assert.deepEqual(w, { first: 10, last: 14, atStart: false, atEnd: true })
  w = mergeChunk(w, { first: 1, lines: Array(9).fill('x'), atStart: true, atEnd: false })
  assert.deepEqual(w, { first: 1, last: 14, atStart: true, atEnd: true })
})

test('moreRequest asks for the next CHUNK lines below or above, none past an edge', () => {
  const w: PreviewWindow = { first: 100, last: 200, atStart: false, atEnd: false }
  assert.deepEqual(moreRequest('f', w, 'down'), { path: 'f', line: 201, before: 0, after: CHUNK - 1 })
  assert.deepEqual(moreRequest('f', w, 'up'), { path: 'f', line: 99, before: CHUNK - 1, after: 0 })
  assert.equal(moreRequest('f', { ...w, atEnd: true }, 'down'), null)
  assert.equal(moreRequest('f', { ...w, first: 1, atStart: true }, 'up'), null)
})

test('edgeReached tells when the scroll is near the top or the bottom', () => {
  const geo = { clientHeight: 300, scrollHeight: 3000 }
  assert.equal(edgeReached({ ...geo, scrollTop: 0 }), 'up')
  assert.equal(edgeReached({ ...geo, scrollTop: 1000 }), null)
  assert.equal(edgeReached({ ...geo, scrollTop: 2650 }), 'down')
})
