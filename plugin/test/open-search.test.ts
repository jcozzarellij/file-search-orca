// Ctrl+Shift+F: the command that replaces Orca's `sidebar.search.toggle`
// writes the search document of the focused workspace and asks the orca CLI
// (faked here) to open it focused.
import { afterEach, assert, test } from 'orca/testing'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setOrcaCliRunner } from '../src/orca-cli.ts'
import { cleanupTemps, makeFolder, makeRepo, makeWorktree, mountOn, mountWithWorkspaces } from './helpers.ts'

const COMMAND = 'file-search.open'

let restoreCli: (() => void) | null = null
afterEach(() => {
  restoreCli?.()
  restoreCli = null
  cleanupTemps()
})

/** Fakes the orca CLI; returns the argument lists it was called with. */
function fakeCli(result = { code: 0, stdout: '{"ok":true}', stderr: '' }): string[][] {
  const calls: string[][] = []
  restoreCli = setOrcaCliRunner(async (_file, args) => {
    calls.push(args)
    return result
  })
  return calls
}

function readDoc(root: string, rel: string): any {
  return JSON.parse(readFileSync(join(root, ...rel.split('/')), 'utf8'))
}

test('in a main checkout the search document goes inside .git and the CLI opens it focused', async () => {
  const repo = makeRepo()
  const calls = fakeCli()
  const { worker } = await mountOn(repo.dir)
  try {
    await worker.command(COMMAND)
    const rel = '.git/file-search/Buscar en archivos.orcasearch'
    assert.equal(readDoc(repo.dir, rel).query, '')
    assert.deepEqual(calls, [['file', 'open', rel, '--worktree', `path:${repo.dir}`, '--focus', '--json']])
    assert.equal(repo.git('status', '--porcelain'), '')
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('in a linked worktree the document goes in a hidden folder that git status never shows', async () => {
  const repo = makeRepo()
  const wt = makeWorktree(repo)
  const calls = fakeCli()
  const { worker } = await mountOn(wt.dir)
  try {
    await worker.command(COMMAND)
    await worker.command(COMMAND)
    const rel = '.file-search/Buscar en archivos.orcasearch'
    assert.ok(existsSync(join(wt.dir, '.file-search', 'Buscar en archivos.orcasearch')))
    assert.equal(calls[0][2], rel)
    assert.equal(calls[0][4], `path:${wt.dir}`)
    assert.equal(wt.git('status', '--porcelain', '--untracked-files=all'), '')
    assert.equal(repo.git('status', '--porcelain', '--untracked-files=all'), '')
    // Opening twice adds the exclude line once.
    const exclude = readFileSync(join(repo.dir, '.git', 'info', 'exclude'), 'utf8')
    assert.equal(exclude.split('.file-search/').length, 2)
  } finally {
    await worker.deactivate()
  }
})

test('the old «Buscar.orcasearch» gives its modes to the new document and is deleted', async () => {
  const repo = makeRepo()
  repo.write(
    '.git/file-search/Buscar.orcasearch',
    JSON.stringify({ version: 1, query: 'viejo', caseSensitive: true, wholeWord: true, regex: false, openedAt: 1, mask: '*.py' })
  )
  fakeCli()
  const { worker } = await mountOn(repo.dir)
  try {
    await worker.command(COMMAND)
    const doc = readDoc(repo.dir, '.git/file-search/Buscar en archivos.orcasearch')
    assert.equal(doc.caseSensitive, true)
    assert.equal(doc.wholeWord, true)
    assert.equal(existsSync(join(repo.dir, '.git', 'file-search', 'Buscar.orcasearch')), false)
  } finally {
    await worker.deactivate()
  }
})

test('a remote workspace answers with a notice and opens nothing', async () => {
  const calls = fakeCli()
  const { worker } = await mountWithWorkspaces([{ id: 'ws-1', path: '/srv/app', hostId: 'ssh-1' }])
  try {
    const res = await worker.command(COMMAND)
    assert.match(String(res), /remoto/)
    assert.deepEqual(calls, [])
  } finally {
    await worker.deactivate()
  }
})

test('the selected text becomes the consulta; without it the document carries none, so the open tab keeps its own', async () => {
  const repo = makeRepo()
  fakeCli()
  const { worker } = await mountOn(repo.dir)
  const rel = '.git/file-search/Buscar en archivos.orcasearch'
  try {
    await worker.command(COMMAND, { query: 'profesor/ listado' })
    const first = readDoc(repo.dir, rel)
    assert.equal(first.query, 'profesor/ listado')
    await worker.command(COMMAND)
    const second = readDoc(repo.dir, rel)
    assert.equal(second.query, '')
    assert.ok(second.openedAt >= first.openedAt)
  } finally {
    await worker.deactivate()
  }
})

test('when the CLI cannot open the tab the command fails, so Orca runs its own search', async () => {
  const repo = makeRepo()
  fakeCli({ code: 1, stdout: '', stderr: 'renderer_unavailable' })
  const { worker } = await mountOn(repo.dir)
  try {
    await assert.rejects(() => worker.command(COMMAND), /renderer_unavailable/)
  } finally {
    await worker.deactivate()
  }
})

test('in a folder that is not a git repo the document goes in a hidden folder of the workspace', async () => {
  const folder = makeFolder({ 'a.txt': 'x\n' })
  const calls = fakeCli()
  const { worker } = await mountOn(folder.dir)
  try {
    await worker.command(COMMAND)
    assert.equal(readDoc(folder.dir, '.file-search/Buscar en archivos.orcasearch').version, 1)
    assert.deepEqual(calls, [['file', 'open', '.file-search/Buscar en archivos.orcasearch', '--worktree', `path:${folder.dir}`, '--focus', '--json']])
  } finally {
    await worker.deactivate()
  }
})
