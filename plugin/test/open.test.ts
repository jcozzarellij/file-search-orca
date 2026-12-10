// The `open` handler: a coincidencia opened in an Orca tab through the orca CLI
// (faked here; the real runner is covered in orca-cli.test.ts).
import { afterEach, assert, test } from 'orca/testing'
import { setOrcaCliRunner } from '../src/orca-cli.ts'
import { cleanupTemps, makeFolder, mountOn } from './helpers.ts'

let restoreCli: (() => void) | null = null
afterEach(() => {
  restoreCli?.()
  restoreCli = null
  cleanupTemps()
})

function fakeCli(result = { code: 0, stdout: '', stderr: '' }): string[][] {
  const calls: string[][] = []
  restoreCli = setOrcaCliRunner(async (_file, args) => {
    calls.push(args)
    return result
  })
  return calls
}

async function open(dir: string, input: Record<string, unknown>): Promise<any> {
  const { worker } = await mountOn(dir)
  try {
    const res: any = await worker.request('open', input as any)
    assert.deepEqual(worker.refusals, [])
    return res
  } finally {
    await worker.deactivate()
  }
}

test('open asks the orca CLI for the file at its line and column, focused, in a path with spaces and ñ', async () => {
  const folder = makeFolder({ 'docencia/vistas año/views.py': 'x = 1\n' })
  const calls = fakeCli()
  const res = await open(folder.dir, { path: 'docencia/vistas año/views.py', line: 12, column: 34 })
  assert.equal(res.ok, true)
  assert.deepEqual(calls, [
    ['file', 'open', 'docencia/vistas año/views.py', '--line', '12', '--column', '34', '--worktree', `path:${folder.dir}`, '--focus']
  ])
})

test('open refuses a path outside the workspace without calling the CLI', async () => {
  const folder = makeFolder({ 'a.py': 'x\n' })
  const calls = fakeCli()
  for (const path of ['../secreto.txt', 'C:\\Windows\\win.ini', '/etc/passwd']) {
    const res = await open(folder.dir, { path, line: 1, column: 1 })
    assert.equal(res.ok, false)
  }
  assert.deepEqual(calls, [])
})

test('open reports the CLI failure as a notice', async () => {
  const folder = makeFolder({ 'a.py': 'x\n' })
  fakeCli({ code: 1, stdout: '', stderr: 'no such file\nmore' })
  const res = await open(folder.dir, { path: 'a.py', line: 1, column: 1 })
  assert.equal(res.ok, false)
  assert.match(res.error, /no such file/)
})
