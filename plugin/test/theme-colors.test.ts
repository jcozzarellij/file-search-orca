// The `themeColors` handler: the installed theme that matches the frame's
// colours (or the one Orca's settings name) gives the colours of each scope.
import { afterEach, assert, test } from 'orca/testing'
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setOrcaDataDir } from '../src/theme-colors.ts'
import { cleanupTemps, makeFolder, mountOn, tempDir } from './helpers.ts'

afterEach(() => {
  setOrcaDataDir(null)
  cleanupTemps()
})

type ThemeFile = { id: string; base: 'dark' | 'light'; tokens: Record<string, string>; tokenColors: unknown[] }

/** An Orca data folder with theme plugins installed as Orca lays them out (`current` names the version folder). */
function dataDir(plugins: Record<string, ThemeFile[]>): string {
  const dir = tempDir('datos orca')
  for (const [key, themes] of Object.entries(plugins)) {
    const root = join(dir, 'plugins', key, 'abc123')
    mkdirSync(join(root, 'themes'), { recursive: true })
    writeFileSync(join(dir, 'plugins', key, 'current'), 'abc123')
    mkdirSync(join(dir, 'plugins', key, '.install-provenance'))
    mkdirSync(join(dir, 'plugins', key, 'zzz-vieja'))
    const later = new Date(Date.now() + 60_000)
    utimesSync(join(dir, 'plugins', key, '.install-provenance'), later, later)
    utimesSync(join(dir, 'plugins', key, 'zzz-vieja'), later, later)
    writeFileSync(
      join(root, 'orca-plugin.json'),
      JSON.stringify({
        manifestVersion: 2,
        id: key.split('.')[1],
        contributes: { themes: themes.map((t) => ({ id: t.id, title: t.id, path: `themes/${t.id}.json` })) }
      })
    )
    for (const t of themes) {
      writeFileSync(join(root, 'themes', `${t.id}.json`), JSON.stringify({ schemaVersion: 1, base: t.base, tokens: t.tokens, tokenColors: t.tokenColors }))
    }
  }
  return dir
}

/** Orca's settings document in the active profile's database. */
function writeSettings(dir: string, settings: Record<string, unknown>): void {
  writeFileSync(join(dir, 'orca-profile-index.json'), JSON.stringify({ schemaVersion: 1, activeProfileId: 'local-default', profiles: [] }))
  mkdirSync(join(dir, 'profiles', 'local-default'), { recursive: true })
  const db = new DatabaseSync(join(dir, 'profiles', 'local-default', 'profile-state.db'))
  db.exec('CREATE TABLE profile_state_documents (domain TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)')
  db.prepare('INSERT INTO profile_state_documents (domain, payload) VALUES (?, ?)').run('settings', JSON.stringify(settings))
  db.close()
}

async function themeColors(input: Record<string, unknown>): Promise<any> {
  const { worker } = await mountOn(makeFolder().dir)
  try {
    const res: any = await worker.request('themeColors', input as any)
    assert.deepEqual(worker.refusals, [])
    return res
  } finally {
    await worker.deactivate()
  }
}

const night: ThemeFile = {
  id: 'night',
  base: 'dark',
  tokens: { '--background': '#161616', '--foreground': '#E1E1E1', '--primary': '#7aa2f7' },
  tokenColors: [
    { settings: { foreground: '#e1e1e1' } },
    { scope: 'keyword', settings: { foreground: '#111111' } },
    { scope: 'keyword.control', settings: { foreground: '#222222', fontStyle: 'italic' } },
    { scope: 'comment, string.quoted', settings: { foreground: '#333333' } },
    { scope: ['entity.name.function', 'support.function'], settings: { foreground: '#444444' } },
    { scope: 'source.css entity.name.tag', settings: { foreground: '#555555' } },
    { scope: 'entity.name.tag', settings: { foreground: '#666666' } },
    { scope: 'entity.name.function.decorator', settings: { fontStyle: 'bold' } }
  ]
}
const day: ThemeFile = {
  id: 'day',
  base: 'light',
  tokens: { '--background': '#eeeeee', '--foreground': '#262626' },
  tokenColors: [{ scope: 'keyword', settings: { foreground: '#999999' } }]
}

test('the theme whose colours match the frame gives each scope its most specific colour', async () => {
  setOrcaDataDir(dataDir({ 'acme.temas': [day, night] }))
  const res = await themeColors({ scheme: 'dark', colors: { background: 'rgb(22, 22, 22)', foreground: 'rgb(225, 225, 225)', primary: 'rgb(122, 162, 247)' } })
  assert.equal(res.ok, true)
  assert.equal(res.theme, 'plugin:acme.temas/night')
  assert.deepEqual(res.styles['keyword.control'], { foreground: '#222222', fontStyle: 'italic' })
  assert.deepEqual(res.styles['keyword.control.import'], { foreground: '#222222', fontStyle: 'italic' })
  assert.deepEqual(res.styles['keyword.operator.logical'], { foreground: '#111111' })
  assert.deepEqual(res.styles['comment.line'], { foreground: '#333333' })
  assert.deepEqual(res.styles['string.quoted.docstring'], { foreground: '#333333' })
  assert.deepEqual(res.styles['support.function.builtin'], { foreground: '#444444' })
  assert.deepEqual(res.styles['entity.name.tag'], { foreground: '#666666' }, 'a rule for one language only does not apply')
  assert.deepEqual(res.styles['entity.name.function.decorator'], { foreground: '#444444', fontStyle: 'bold' }, 'colour and style resolve apart')
  assert.equal(res.styles['constant.numeric'], undefined, 'no rule: the editor foreground')
})

test('a theme without --primary still matches by background and foreground', async () => {
  setOrcaDataDir(dataDir({ 'acme.temas': [night, day] }))
  const res = await themeColors({ scheme: 'light', colors: { background: '#EEE', foreground: '#262626', primary: '#2f64d2' } })
  assert.equal(res.theme, 'plugin:acme.temas/day')
  assert.deepEqual(res.styles['keyword.control'], { foreground: '#999999' })
})

test("the theme Orca's settings name wins when two themes share colours", async () => {
  const twin: ThemeFile = { ...night, id: 'twin', tokenColors: [{ scope: 'keyword', settings: { foreground: '#abcdef' } }] }
  const dir = dataDir({ 'acme.temas': [night], 'otro.temas': [twin] })
  writeSettings(dir, { theme: 'dark', pluginAppTheme: null, pluginAppThemeLight: null, pluginAppThemeDark: 'plugin:otro.temas/twin' })
  setOrcaDataDir(dir)
  const res = await themeColors({ scheme: 'dark', colors: { background: '#161616', foreground: '#e1e1e1', primary: '#7aa2f7' } })
  assert.equal(res.theme, 'plugin:otro.temas/twin')
  assert.deepEqual(res.styles['keyword.control'], { foreground: '#abcdef' })
})

test("the settings' theme is ignored when its colours are not the frame's", async () => {
  const dir = dataDir({ 'acme.temas': [night, day] })
  writeSettings(dir, { pluginAppThemeDark: 'plugin:acme.temas/day' })
  setOrcaDataDir(dir)
  const res = await themeColors({ scheme: 'dark', colors: { background: '#161616', foreground: '#e1e1e1', primary: '#7aa2f7' } })
  assert.equal(res.theme, 'plugin:acme.temas/night')
})

test('with no matching theme the colours are a default dark or light palette', async () => {
  setOrcaDataDir(dataDir({ 'acme.temas': [night] }))
  const dark = await themeColors({ scheme: 'dark', colors: { background: '#000000', foreground: '#ffffff', primary: '#ff0000' } })
  assert.equal(dark.ok, true)
  assert.equal(dark.theme, null)
  assert.match(dark.styles['keyword.control'].foreground, /^#[0-9a-f]{6}$/)
  const light = await themeColors({ scheme: 'light', colors: {} })
  assert.notEqual(light.styles['keyword.control'].foreground, dark.styles['keyword.control'].foreground)
  setOrcaDataDir(join(tempDir('vacia'), 'no existe'))
  const none = await themeColors({ scheme: 'dark', colors: {} })
  assert.deepEqual(none.styles, dark.styles)
})

test('a theme file that is not valid JSON is skipped', async () => {
  const dir = dataDir({ 'acme.temas': [night] })
  writeFileSync(join(dir, 'plugins', 'acme.temas', 'abc123', 'themes', 'night.json'), '{ roto')
  setOrcaDataDir(dir)
  const res = await themeColors({ scheme: 'dark', colors: { background: '#161616', foreground: '#e1e1e1' } })
  assert.equal(res.ok, true)
  assert.equal(res.theme, null)
})
