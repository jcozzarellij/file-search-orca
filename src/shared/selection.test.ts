import { assert, test } from 'orca/testing'
import { createSelection } from './selection.ts'

function setup() {
  const events: string[] = []
  const sel = createSelection({
    onChange: (index) => events.push(`select:${index}`),
    onOpen: (index) => events.push(`open:${index}`),
    onClose: () => events.push('close')
  })
  return { sel, events }
}

const key = (k: string, extra: Record<string, boolean> = {}) => ({ key: k, ...extra })

test('new results select the first row; no results select nothing', () => {
  const { sel, events } = setup()
  sel.setCount(3)
  assert.equal(sel.current(), 0)
  sel.setCount(0)
  assert.equal(sel.current(), -1)
  assert.deepEqual(events, ['select:0', 'select:-1'])
})

test('arrows move the selection and stop at both ends', () => {
  const { sel, events } = setup()
  sel.setCount(3)
  assert.equal(sel.handleKey(key('ArrowDown')), true)
  sel.handleKey(key('ArrowDown'))
  sel.handleKey(key('ArrowDown'))
  assert.equal(sel.current(), 2)
  sel.handleKey(key('ArrowUp'))
  sel.handleKey(key('ArrowUp'))
  sel.handleKey(key('ArrowUp'))
  assert.equal(sel.current(), 0)
  assert.deepEqual(events, ['select:0', 'select:1', 'select:2', 'select:1', 'select:0'])
})

test('a click selects that row, and a double click selects and opens it', () => {
  const { sel, events } = setup()
  sel.setCount(5)
  sel.click(3)
  assert.equal(sel.current(), 3)
  sel.doubleClick(4)
  assert.equal(sel.current(), 4)
  sel.click(9)
  assert.equal(sel.current(), 4)
  assert.deepEqual(events, ['select:0', 'select:3', 'select:4', 'open:4'])
})

test('Enter opens the selected row, and does nothing without one', () => {
  const { sel, events } = setup()
  assert.equal(sel.handleKey(key('Enter')), false)
  sel.setCount(2)
  sel.handleKey(key('ArrowDown'))
  assert.equal(sel.handleKey(key('Enter')), true)
  assert.deepEqual(events, ['select:0', 'select:1', 'open:1'])
})

test('Esc closes the tab, and keys with modifiers or other keys are not handled', () => {
  const { sel, events } = setup()
  sel.setCount(2)
  assert.equal(sel.handleKey(key('Escape')), true)
  for (const ev of [key('ArrowDown', { ctrlKey: true }), key('Enter', { shiftKey: true }), key('Escape', { altKey: true }), key('a')]) {
    assert.equal(sel.handleKey(ev), false)
  }
  assert.equal(sel.current(), 0)
  assert.deepEqual(events, ['select:0', 'close'])
})

test('in another control (the máscara field) Enter and arrows are not handled; Esc still closes', () => {
  const { sel, events } = setup()
  sel.setCount(3)
  for (const k of ['Enter', 'ArrowDown', 'ArrowUp']) assert.equal(sel.handleKey({ key: k, origin: 'other' }), false, k)
  assert.equal(sel.handleKey({ key: 'Escape', origin: 'other' }), true)
  assert.equal(sel.handleKey({ key: 'Enter', origin: 'field' }), true)
  assert.deepEqual(events, ['select:0', 'close', 'open:0'])
})