// Where the orca CLI is looked for, the runner tests swap, and the real runner
// against a stand-in .cmd (the real orca is never started in tests).
import { afterEach, assert, test } from 'orca/testing'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { orcaCli, orcaCliCandidates, orcaCliRunner, pickOrcaCli, setOrcaCliRunner } from '../src/orca-cli.ts'
import { cleanupTemps, tempDir } from './helpers.ts'

afterEach(cleanupTemps)

test('on Windows the orca CLI is looked for as orca.exe (started without cmd.exe), then orca.cmd, in the app resources before PATH', () => {
  const candidates = orcaCliCandidates('win32', { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, 'C:\\Apps\\Orca\\Orca.exe')
  assert.deepEqual(candidates, [
    'C:\\Users\\u\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe',
    'C:\\Users\\u\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.cmd',
    'C:\\Apps\\Orca\\resources\\bin\\orca.exe',
    'C:\\Apps\\Orca\\resources\\bin\\orca.cmd',
    'orca'
  ])
  assert.equal(pickOrcaCli(candidates, (p) => p.endsWith('.cmd')), candidates[1])
  assert.equal(pickOrcaCli(candidates, () => true), candidates[0])
  assert.equal(pickOrcaCli(candidates, () => false), 'orca')
  assert.deepEqual(orcaCliCandidates('linux', {}, '/usr/bin/node'), ['orca'])
})

test('a runner set by a test is what handlers get, and restoring puts the previous one back', async () => {
  const calls: string[][] = []
  const restore = setOrcaCliRunner(async (file, args) => {
    calls.push([file, ...args])
    return { code: 0, stdout: 'ok', stderr: '' }
  })
  try {
    const res = await orcaCli()('orca', ['file', 'open', 'a.py'], {})
    assert.equal(res.stdout, 'ok')
    assert.deepEqual(calls, [['orca', 'file', 'open', 'a.py']])
  } finally {
    restore()
  }
})

test('the real runner passes the open arguments (path with spaces, line, column) to a stand-in CLI', async () => {
  if (process.platform !== 'win32') return
  const dir = tempDir('cli-open')
  mkdirSync(dir, { recursive: true })
  const cli = join(dir, 'orca.cmd')
  writeFileSync(cli, '@echo off\r\necho args:%*\r\n')

  const res = await orcaCliRunner(cli)(
    'orca',
    ['file', 'open', 'docencia/vistas año/views.py', '--line', '12', '--column', '34', '--worktree', 'path:C:\\a b'],
    {}
  )

  assert.equal(res.code, 0, res.stderr)
  assert.match(res.stdout, /args:file open "?docencia\/vistas a.o\/views\.py"? --line 12 --column 34 --worktree "?path:C:\\a b"?/)
})

test('the real runner starts an .exe CLI directly, its arguments untouched by cmd.exe quoting', async () => {
  // node.exe stands in for orca.exe: `-e` prints the arguments after the script.
  const res = await orcaCliRunner(process.execPath)(
    'orca',
    ['-e', 'console.log(JSON.stringify(process.argv.slice(1)))', 'file', 'open', 'vistas año/a&b "c".py', '--worktree', 'path:C:\\a b'],
    {}
  )

  assert.equal(res.code, 0, res.stderr)
  assert.deepEqual(JSON.parse(res.stdout), ['file', 'open', 'vistas año/a&b "c".py', '--worktree', 'path:C:\\a b'])
})

test('the real runner starts a .cmd CLI through cmd.exe and returns its output', async () => {
  if (process.platform !== 'win32') return
  const dir = tempDir('cli')
  mkdirSync(dir, { recursive: true })
  const cli = join(dir, 'orca.cmd')
  writeFileSync(cli, '@echo off\r\necho args:%*\r\n')

  const res = await orcaCliRunner(cli)('orca', ['plugin', 'list', '--json'], {})

  assert.equal(res.code, 0, res.stderr)
  assert.match(res.stdout, /args:plugin list --json/)
})
