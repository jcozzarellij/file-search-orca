import { assert, test } from 'orca/testing'
import { loadTypePrefs, rememberCustom, saveTypeSelection, type TypePrefsStorage } from './type-prefs.ts'

/** In-memory stand-in for orca.storage; a "restart" is a new reader over the same data. */
function memoryStorage(data: Record<string, unknown> = {}): TypePrefsStorage & { data: Record<string, unknown> } {
  return {
    data,
    get: async (key) => data[key],
    set: async (key, value) => {
      data[key] = JSON.parse(JSON.stringify(value))
    },
    delete: async (key) => {
      delete data[key]
    }
  }
}

test('with nothing stored: no types, minified files excluded, no Personalizada, no recents', async () => {
  assert.deepEqual(await loadTypePrefs(memoryStorage()), { types: [], excludeMinified: true, custom: '', recents: [] })
})

test('the selection survives a restart', async () => {
  const storage = memoryStorage()
  await saveTypeSelection(storage, { types: ['python', '.vue'], excludeMinified: false, custom: '!tests/*' })
  assert.deepEqual(await loadTypePrefs(memoryStorage(storage.data)), {
    types: ['python', '.vue'],
    excludeMinified: false,
    custom: '!tests/*',
    recents: []
  })
})

test('Personalizada texts are remembered, newest first, the last 5', async () => {
  const storage = memoryStorage()
  for (const t of ['*.a', '*.b', '*.c', '*.d', '*.e', '*.f']) await rememberCustom(storage, t)
  assert.deepEqual(await rememberCustom(storage, '*.c'), ['*.c', '*.f', '*.e', '*.d', '*.b'])
  assert.deepEqual((await loadTypePrefs(memoryStorage(storage.data))).recents, ['*.c', '*.f', '*.e', '*.d', '*.b'])
})

test('garbage in storage is ignored', async () => {
  const prefs = await loadTypePrefs(memoryStorage({ 'search.types': { types: ['python', 3, 'nada de nada'], excludeMinified: 'x', custom: 7 }, 'search.customRecents': 'x' }))
  assert.deepEqual(prefs, { types: ['python'], excludeMinified: true, custom: '', recents: [] })
})

test('an old máscara that was on becomes Personalizada, its recents carry over, and the old keys go', async () => {
  const storage = memoryStorage({ mask: { enabled: true, text: '*.py, !*.min.js' }, maskRecents: ['*.html', '*.py, !*.min.js'] })
  const prefs = await loadTypePrefs(storage)
  assert.equal(prefs.custom, '*.py, !*.min.js')
  assert.deepEqual(prefs.recents, ['*.html', '*.py, !*.min.js'])
  assert.equal('mask' in storage.data, false)
  assert.equal('maskRecents' in storage.data, false)
  assert.deepEqual(await loadTypePrefs(memoryStorage(storage.data)), prefs)
})

test('an old máscara that was off only joins the recents and filters nothing', async () => {
  const storage = memoryStorage({ mask: { enabled: false, text: '*.md' }, maskRecents: ['*.html'] })
  const prefs = await loadTypePrefs(storage)
  assert.equal(prefs.custom, '')
  assert.deepEqual(prefs.recents, ['*.md', '*.html'])
})

test('the migration runs once: the new keys win over stray old ones, whose text is kept in the recents', async () => {
  const storage = memoryStorage({ 'search.types': { types: ['html'], excludeMinified: true, custom: '' }, mask: { enabled: true, text: '*.py' } })
  const prefs = await loadTypePrefs(storage)
  assert.deepEqual(prefs.types, ['html'])
  assert.equal(prefs.custom, '')
  assert.deepEqual(prefs.recents, ['*.py'])
  assert.equal('mask' in storage.data, false)
})
