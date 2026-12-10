import { assert, test } from 'orca/testing'
import { COMMON_MASKS, MAX_RECENT_MASKS, dropdownMasks, effectiveMask, parseMask, rememberMask } from './masks.ts'

test('parseMask splits on commas and trims spaces', () => {
  assert.deepEqual(parseMask('*.py, *.html'), ['*.py', '*.html'])
  assert.deepEqual(parseMask('  urls.py  '), ['urls.py'])
})

test('parseMask keeps the negation and drops empty pieces', () => {
  assert.deepEqual(parseMask('*.js, !*.min.js,, ,'), ['*.js', '!*.min.js'])
  assert.deepEqual(parseMask('! *.log'), ['!*.log'])
})

test('parseMask answers null when there is no glob', () => {
  assert.equal(parseMask(''), null)
  assert.equal(parseMask(' , ,'), null)
  assert.equal(parseMask('!'), null)
})

test('effectiveMask is null when the mask is off, whatever its text', () => {
  assert.equal(effectiveMask({ enabled: false, text: '*.py' }), null)
  assert.deepEqual(effectiveMask({ enabled: true, text: '*.py, !*.min.py' }), ['*.py', '!*.min.py'])
  assert.equal(effectiveMask({ enabled: true, text: '' }), null)
})

test('rememberMask puts the newest first without duplicates', () => {
  let recents = rememberMask([], '*.py')
  recents = rememberMask(recents, '*.html')
  recents = rememberMask(recents, ' *.py ')
  assert.deepEqual(recents, ['*.py', '*.html'])
})

test('rememberMask ignores empty text and caps the list', () => {
  assert.deepEqual(rememberMask(['*.py'], '  '), ['*.py'])
  let recents: string[] = []
  for (let i = 0; i < MAX_RECENT_MASKS + 5; i++) recents = rememberMask(recents, `*.e${i}`)
  assert.equal(recents.length, MAX_RECENT_MASKS)
  assert.equal(recents[0], `*.e${MAX_RECENT_MASKS + 4}`)
})

test('dropdownMasks lists recents first, then the common ones not already there', () => {
  const items = dropdownMasks(['*.rs', COMMON_MASKS[0]])
  assert.deepEqual(items.slice(0, 2), ['*.rs', COMMON_MASKS[0]])
  assert.equal(items.filter((m) => m === COMMON_MASKS[0]).length, 1)
  assert.equal(items.length, COMMON_MASKS.length + 1)
})
