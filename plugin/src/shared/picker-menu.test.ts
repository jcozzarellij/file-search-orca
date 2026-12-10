import { assert, test } from 'orca/testing'
import { fileTypeById } from './file-types.ts'
import { clearFilter, moveHot, pickerEntries, pickRecent, toggleMinified, toggleType, type PickerEntry } from './picker-menu.ts'
import type { MenuType, TypeSelection } from './type-filter.ts'

const sel = (patch: Partial<TypeSelection> = {}): TypeSelection => ({ types: [], excludeMinified: true, custom: '', ...patch })
const row = (id: string, checked = false): MenuType => ({ type: fileTypeById(id)!, files: 1, count: '1', dimmed: false, checked })
const kinds = (entries: PickerEntry[]) => entries.map((e) => (e.kind === 'type' ? e.row.type.id : e.kind))

test('the menu lists Todos, the types, Excluir, Recientes and Personalizada, in that order', () => {
  const entries = pickerEntries({ types: [row('python'), row('html')], showAll: false, selection: sel(), recents: ['*.vue'] })
  assert.deepEqual(kinds(entries), ['all', 'sep', 'label', 'python', 'html', 'sep', 'label', 'minified', 'sep', 'label', 'recent', 'sep', 'custom'])
})

test('Todos is checked only without an active filter', () => {
  const all = (s: TypeSelection) => pickerEntries({ types: [], showAll: false, selection: s, recents: [] }).find((e) => e.kind === 'all')
  assert.deepEqual(all(sel()), { kind: 'all', key: 'all', checked: true })
  assert.deepEqual(all(sel({ custom: '*.vue' })), { kind: 'all', key: 'all', checked: false })
})

test('past ten types the rest hide behind «Más tipos…», except the checked ones', () => {
  const ids = ['python', 'html', 'javascript', 'css', 'json', 'markdown', 'text', 'sql', '.vue', '.go', '.rs', '.rb']
  const types = ids.map((id) => row(id, id === '.rb'))
  const entries = pickerEntries({ types, showAll: false, selection: sel({ types: ['.rb'] }), recents: [] })
  const shown = entries.filter((e) => e.kind === 'type').map((e) => (e.kind === 'type' ? e.row.type.id : ''))
  assert.deepEqual(shown, [...ids.slice(0, 10), '.rb'])
  assert.deepEqual(entries.find((e) => e.kind === 'more'), { kind: 'more', key: 'more', hidden: 1 })
  const open = pickerEntries({ types, showAll: true, selection: sel({ types: ['.rb'] }), recents: [] })
  assert.equal(open.filter((e) => e.kind === 'type').length, 12)
  assert.equal(open.some((e) => e.kind === 'more'), false)
})

test('without recents there is no Recientes section', () => {
  const entries = pickerEntries({ types: [], showAll: false, selection: sel(), recents: [] })
  assert.equal(entries.some((e) => e.kind === 'label' && e.text === 'Recientes'), false)
})

test('a recent equal to Personalizada is checked', () => {
  const entries = pickerEntries({ types: [], showAll: false, selection: sel({ custom: '*.vue' }), recents: ['*.vue', 'urls.py'] })
  const recents = entries.filter((e) => e.kind === 'recent')
  assert.deepEqual(
    recents.map((e) => (e.kind === 'recent' ? [e.text, e.checked] : null)),
    [['*.vue', true], ['urls.py', false]]
  )
})

test('checking a type adds it at the end; checking it again removes it', () => {
  assert.deepEqual(toggleType(sel({ types: ['html'] }), 'python').types, ['html', 'python'])
  assert.deepEqual(toggleType(sel({ types: ['html', 'python'] }), 'html').types, ['python'])
})

test('Todos quits the types and Personalizada but keeps Excluir minificados', () => {
  assert.deepEqual(clearFilter(sel({ types: ['python'], custom: '*.vue', excludeMinified: false })), sel({ excludeMinified: false }))
})

test('Excluir minificados toggles', () => {
  assert.equal(toggleMinified(sel()).excludeMinified, false)
  assert.equal(toggleMinified(sel({ excludeMinified: false })).excludeMinified, true)
})

test('a recent becomes Personalizada; picking the active one clears it', () => {
  assert.equal(pickRecent(sel(), 'urls.py').custom, 'urls.py')
  assert.equal(pickRecent(sel({ custom: 'urls.py' }), 'urls.py').custom, '')
})

test('the arrows skip labels and separators and wrap around', () => {
  const entries = pickerEntries({ types: [row('python')], showAll: false, selection: sel(), recents: [] })
  // all, sep, label, python, sep, label, minified, sep, custom
  assert.equal(moveHot(entries, -1, 1), 0)
  assert.equal(moveHot(entries, 0, 1), 3)
  assert.equal(moveHot(entries, 3, 1), 6)
  assert.equal(moveHot(entries, 6, 1), 8)
  assert.equal(moveHot(entries, 8, 1), 0)
  assert.equal(moveHot(entries, 0, -1), 8)
  assert.equal(moveHot(entries, -1, -1), 8)
})
