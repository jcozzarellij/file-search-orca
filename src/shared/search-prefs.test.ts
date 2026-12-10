import { assert, test } from 'orca/testing'
import { HISTORY_LIMIT, loadLastQuery, loadPrefs, rememberQuery, saveLastQuery, saveModes, type PrefsStorage } from './search-prefs.ts'

/** In-memory stand-in for orca.storage; a "restart" is a new reader over the same data. */
function memoryStorage(data: Record<string, unknown> = {}): PrefsStorage & { data: Record<string, unknown> } {
  return {
    data,
    get: async (key) => data[key],
    set: async (key, value) => {
      data[key] = JSON.parse(JSON.stringify(value))
    }
  }
}

test('with nothing stored the modes are off and the history is empty', async () => {
  assert.deepEqual(await loadPrefs(memoryStorage()), { caseSensitive: false, wholeWord: false, regex: false, history: [] })
})

test('the modes survive a restart', async () => {
  const storage = memoryStorage()
  await saveModes(storage, { caseSensitive: true, wholeWord: false, regex: true })
  const reopened = await loadPrefs(memoryStorage(storage.data))
  assert.deepEqual([reopened.caseSensitive, reopened.wholeWord, reopened.regex], [true, false, true])
})

test('the history keeps the most recent consulta first, without repeats and without blanks', async () => {
  const storage = memoryStorage()
  await rememberQuery(storage, 'profesor/')
  await rememberQuery(storage, 'listado.html')
  await rememberQuery(storage, '   ')
  await rememberQuery(storage, 'profesor/')
  assert.deepEqual((await loadPrefs(storage)).history, ['profesor/', 'listado.html'])
})

test('the history is cut to its limit, dropping the oldest', async () => {
  const storage = memoryStorage()
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) await rememberQuery(storage, `q${i}`)
  const { history } = await loadPrefs(storage)
  assert.equal(history.length, HISTORY_LIMIT)
  assert.equal(history[0], `q${HISTORY_LIMIT + 4}`)
  assert.equal(history[HISTORY_LIMIT - 1], 'q5')
})

test('garbage in storage is ignored', async () => {
  const prefs = await loadPrefs(memoryStorage({ 'search.modes': 'x', 'search.history': [1, 'ok', null] }))
  assert.deepEqual(prefs, { caseSensitive: false, wholeWord: false, regex: false, history: ['ok'] })
})

test('the last consulta survives a restart, and is empty when none was typed', async () => {
  const storage = memoryStorage()
  assert.equal(await loadLastQuery(storage), '')
  await saveLastQuery(storage, 'profesor/')
  await saveLastQuery(storage, 'año ñandú')
  assert.equal(await loadLastQuery(memoryStorage(storage.data)), 'año ñandú')
  assert.equal(await loadLastQuery(memoryStorage({ 'search.lastQuery': 7 })), '')
})