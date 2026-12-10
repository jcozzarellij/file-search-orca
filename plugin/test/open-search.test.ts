// Ctrl+Shift+F: the command that replaces Orca's `sidebar.search.toggle`
// writes the search document of the focused workspace and opens it with the
// host's `editor.open` (no orca CLI: that took ~700 ms).
import { afterEach, assert, beforeEach, hostError, test } from 'orca/testing'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setOrcaCliRunner } from '../src/orca-cli.ts'
import { cleanupTemps, makeFolder, makeRepo, makeWorktree, mountOn, mountWithWorkspaces } from './helpers.ts'

const COMMAND = 'file-search.open'
const OPENED = { 'editor.open': { opened: true } }

/** The orca CLI must not run: any call fails the test. */
let restoreCli: (() => void) | null = null
beforeEach(() => {
  restoreCli = setOrcaCliRunner(async (_file, args) => {
    throw new Error(`orca CLI called: ${args.join(' ')}`)
  })
})
afterEach(() => {
  restoreCli?.()
  restoreCli = null
  cleanupTemps()
})

function readDoc(root: string, rel: string): any {
  return JSON.parse(readFileSync(join(root, ...rel.split('/')), 'utf8'))
}

test('in a main checkout the search document goes inside .git and editor.open opens it in the focused workspace', async () => {
  const repo = makeRepo()
  const { worker, host } = await mountOn(repo.dir, { results: OPENED })
  try {
    await worker.command(COMMAND)
    const rel = '.git/file-search/Buscar en archivos.orcasearch'
    assert.equal(readDoc(repo.dir, rel).query, '')
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'ws-1', path: rel }])
    assert.equal(repo.git('status', '--porcelain'), '')
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('in a linked worktree the document goes in a hidden folder that git status never shows', async () => {
  const repo = makeRepo()
  const wt = makeWorktree(repo)
  const { worker, host } = await mountOn(wt.dir, { results: OPENED })
  try {
    await worker.command(COMMAND)
    await worker.command(COMMAND)
    const rel = '.file-search/Buscar en archivos.orcasearch'
    assert.ok(existsSync(join(wt.dir, '.file-search', 'Buscar en archivos.orcasearch')))
    assert.deepEqual(host.callsOf('editor.open')[0], { workspaceId: 'ws-1', path: rel })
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
  const { worker } = await mountOn(repo.dir, { results: OPENED })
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
  const { worker, host } = await mountWithWorkspaces([{ id: 'ws-1', path: '/srv/app', hostId: 'ssh-1' }], 'ws-1', { results: OPENED })
  try {
    const res = await worker.command(COMMAND)
    assert.match(String(res), /remoto/)
    assert.deepEqual(host.callsOf('editor.open'), [])
  } finally {
    await worker.deactivate()
  }
})

test('the selected text becomes the consulta; without it the document carries none, so the open tab keeps its own', async () => {
  const repo = makeRepo()
  const { worker } = await mountOn(repo.dir, { results: OPENED })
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

test('when Orca cannot open the tab the command fails, so Orca runs its own search', async () => {
  const repo = makeRepo()
  const { worker } = await mountOn(repo.dir, {
    results: {
      'editor.open': () => {
        throw hostError('unavailable', 'Orca has no window open to do this in')
      }
    }
  })
  try {
    await assert.rejects(() => worker.command(COMMAND), /no window/)
  } finally {
    await worker.deactivate()
  }
})

test('in a folder that is not a git repo the document goes in a hidden folder of the workspace', async () => {
  const folder = makeFolder({ 'a.txt': 'x\n' })
  const { worker, host } = await mountOn(folder.dir, { results: OPENED })
  try {
    await worker.command(COMMAND)
    assert.equal(readDoc(folder.dir, '.file-search/Buscar en archivos.orcasearch').version, 1)
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'ws-1', path: '.file-search/Buscar en archivos.orcasearch' }])
  } finally {
    await worker.deactivate()
  }
})
