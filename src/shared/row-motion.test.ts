import { assert, test } from 'orca/testing'
import { ANIMATED_ROWS, enteringRows } from './row-motion.ts'

test('rows that were not drawn before enter, staggered in order', () => {
  const entering = enteringRows(new Set(['f:a', 'm:1']), ['f:a', 'm:1', 'f:b', 'm:2'])
  assert.deepEqual([...entering], [['f:b', 0], ['m:2', 1]])
})

test('at most ANIMATED_ROWS rows animate; the rest just appear', () => {
  const keys = Array.from({ length: ANIMATED_ROWS + 5 }, (_, i) => `m:${i}`)
  const entering = enteringRows(new Set(), keys)
  assert.equal(entering.size, ANIMATED_ROWS)
  assert.equal(entering.get(`m:${ANIMATED_ROWS - 1}`), ANIMATED_ROWS - 1)
  assert.equal(entering.has(`m:${ANIMATED_ROWS}`), false)
})

test('the same rows again animate none', () => {
  assert.equal(enteringRows(new Set(['f:a']), ['f:a']).size, 0)
})
