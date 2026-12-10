import { assert, test } from 'orca/testing'
import { MAX_RECENT_MASKS, parseMask, rememberMask } from './masks.ts'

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

test('rememberMask puts the newest first without duplicates', () => {
  let recents = rememberMask([], '*.py')
  recents = rememberMask(recents, '*.html')
  recents = rememberMask(recents, ' *.py ')
  assert.deepEqual(recents, ['*.py', '*.html'])
})

test('rememberMask ignores empty text and keeps the last 5', () => {
  assert.equal(MAX_RECENT_MASKS, 5)
  assert.deepEqual(rememberMask(['*.py'], '  '), ['*.py'])
  let recents: string[] = []
  for (let i = 0; i < MAX_RECENT_MASKS + 5; i++) recents = rememberMask(recents, `*.e${i}`)
  assert.equal(recents.length, MAX_RECENT_MASKS)
  assert.equal(recents[0], `*.e${MAX_RECENT_MASKS + 4}`)
})
