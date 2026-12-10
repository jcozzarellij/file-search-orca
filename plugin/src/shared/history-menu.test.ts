import { assert, test } from 'orca/testing'
import { closedHistory, historyKey, type HistoryMenu } from './history-menu.ts'

const items = ['profesor/', 'listado.html', 'ProfesorView']

function press(menu: HistoryMenu, key: string, altKey = false) {
  return historyKey(menu, { key, altKey }, items)
}

test('Alt+↓ opens the history on its most recent consulta; plain arrows are left to the results', () => {
  assert.deepEqual(press(closedHistory, 'ArrowDown'), { menu: closedHistory, handled: false })
  assert.deepEqual(press(closedHistory, 'ArrowDown', true), { menu: { open: true, index: 0 }, handled: true })
  assert.deepEqual(historyKey(closedHistory, { key: 'ArrowDown', altKey: true }, []), { menu: closedHistory, handled: false })
})

test('while open the arrows move inside the history and stop at both ends', () => {
  let menu = press(closedHistory, 'ArrowDown', true).menu
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown']) menu = press(menu, k).menu
  assert.deepEqual(menu, { open: true, index: 2 })
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp']) menu = press(menu, k).menu
  assert.deepEqual(menu, { open: true, index: 0 })
})

test('Enter on an option picks that consulta (to search it), and closes the history', () => {
  const open = press(press(closedHistory, 'ArrowDown', true).menu, 'ArrowDown').menu
  assert.deepEqual(press(open, 'Enter'), { menu: closedHistory, handled: true, pick: 'listado.html' })
})

test('Esc and Alt+↑ close only the history; any other key closes it and goes on to the field', () => {
  const open = press(closedHistory, 'ArrowDown', true).menu
  assert.deepEqual(press(open, 'Escape'), { menu: closedHistory, handled: true })
  assert.deepEqual(press(open, 'ArrowUp', true), { menu: closedHistory, handled: true })
  assert.deepEqual(press(open, 'Alt'), { menu: open, handled: false })
  assert.deepEqual(press(open, 'a'), { menu: closedHistory, handled: false })
  assert.deepEqual(press(closedHistory, 'Escape'), { menu: closedHistory, handled: false })
})
