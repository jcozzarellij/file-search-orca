import { assert, test } from 'orca/testing'
import { lineHeightPx } from './typography.ts'

// Monaco reads lineHeight 0 as automatic and a value below 8 as a multiple of the font size.
test('line height 0 is automatic: about 1.35 times the font size', () => {
  assert.equal(lineHeightPx({ fontSize: 14, lineHeight: 0 }), 19)
})

test('a line height below 8 is a multiple of the font size', () => {
  assert.equal(lineHeightPx({ fontSize: 12, lineHeight: 1.5 }), 18)
})

test('a line height of 8 or more is already in pixels', () => {
  assert.equal(lineHeightPx({ fontSize: 13, lineHeight: 20 }), 20)
})
