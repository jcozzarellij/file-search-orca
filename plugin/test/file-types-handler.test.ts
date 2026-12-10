// The fileTypes handler: `rg --files` (the bundled rg.exe) over real temp
// folders, with the same rules as search.
import { afterEach, assert, test } from 'orca/testing'
import { FILE_TYPES_LIMIT } from '../src/shared/protocol.ts'
import { cleanupTemps, makeFolder, makeRepo, mountOn, mountWithWorkspaces } from './helpers.ts'

afterEach(cleanupTemps)

async function fileTypes(dir: string): Promise<any> {
  const { worker } = await mountOn(dir)
  try {
    const res: any = await worker.request('fileTypes')
    assert.deepEqual(worker.refusals, [])
    return res
  } finally {
    await worker.deactivate()
  }
}

test('a second fileTypes within seconds answers from the worker cache, without listing the files again', async () => {
  const folder = makeFolder({ 'a.py': '', 'b.py': '' })
  const { worker } = await mountOn(folder.dir)
  try {
    const first: any = await worker.request('fileTypes')
    folder.write('c.py', '')
    const second: any = await worker.request('fileTypes')
    assert.deepEqual(first.types, [{ id: 'python', files: 2 }])
    assert.deepEqual(second, first)
  } finally {
    await worker.deactivate()
  }
})

test('fileTypes counts the workspace files by type, most files first', async () => {
  const folder = makeFolder({
    'docencia/views.py': '',
    'docencia/urls.py': '',
    'docencia/models.PY': '',
    'templates/listado.html': '',
    'templates/base.html': '',
    'src/App.vue': '',
    'Dockerfile': '',
    '.env.example': '',
    'LICENSE': ''
  })
  const res = await fileTypes(folder.dir)
  assert.equal(res.ok, true)
  assert.deepEqual(res.types, [
    { id: 'python', files: 3 },
    { id: 'html', files: 2 },
    { id: '.vue', files: 1 },
    { id: 'Dockerfile', files: 1 },
    { id: 'text', files: 1 }
  ])
  assert.equal(res.files, 9)
  assert.equal(res.truncated, false)
})

test('fileTypes with more types than FILE_TYPES_LIMIT cuts the list and says so', async () => {
  const files: Record<string, string> = {}
  for (let i = 0; i <= FILE_TYPES_LIMIT; i++) files[`f${i}.x${i}`] = ''
  const res = await fileTypes(makeFolder(files).dir)
  assert.equal(res.ok, true)
  assert.equal(res.types.length, FILE_TYPES_LIMIT)
  assert.equal(res.truncated, true)
})

test('fileTypes follows the search rules: .gitignore, hidden files, never .git nor the search document', async () => {
  const repo = makeRepo({ '.gitignore': 'build/\n', 'a.py': '', '.github/ci.yml': '', 'build/x.js': '' })
  repo.write('.git/file-search/Buscar en archivos.orcasearch', '{}')
  const res = await fileTypes(repo.dir)
  assert.equal(res.ok, true)
  assert.deepEqual(res.types, [
    { id: 'python', files: 1 },
    { id: 'text', files: 1 }
  ])
})

test('fileTypes in an empty folder answers no types', async () => {
  const res = await fileTypes(makeFolder().dir)
  assert.deepEqual(res, { ok: true, types: [], files: 0, truncated: false })
})

test('without a focused workspace fileTypes answers a notice', async () => {
  const { worker } = await mountWithWorkspaces([], null)
  try {
    const res: any = await worker.request('fileTypes')
    assert.equal(res.ok, false)
    assert.ok(res.error)
  } finally {
    await worker.deactivate()
  }
})
