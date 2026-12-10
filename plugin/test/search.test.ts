// The search handler: the bundled rg.exe over real temp folders with spaces
// and ñ in their paths.
import { afterEach, assert, test } from 'orca/testing'
import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUNDLED_RIPGREP, setBundledRipgrep } from '../src/ripgrep.ts'
import { searchFolder } from '../src/search.ts'
import { parseMask } from '../src/shared/masks.ts'
import { baseMask, exactMask } from '../src/shared/type-filter.ts'
import { cleanupTemps, makeFolder, makeRepo, makeWorktree, mountOn } from './helpers.ts'

let restoreRg: (() => void) | null = null
let savedPath: string | undefined
afterEach(() => {
  restoreRg?.()
  restoreRg = null
  if (savedPath !== undefined) process.env.PATH = savedPath
  savedPath = undefined
  cleanupTemps()
})

async function search(dir: string, input: Record<string, unknown>): Promise<any> {
  const { worker } = await mountOn(dir)
  try {
    const res: any = await worker.request('search', input as any)
    assert.deepEqual(worker.refusals, [])
    return res
  } finally {
    await worker.deactivate()
  }
}

test('a literal consulta finds `profesor/` and `a.b(` without reading them as regex', async () => {
  const folder = makeFolder({
    'docencia/views.py': "return render(request, 'docencia/profesor/listado.html')\nprofesorX\n",
    'calc.js': 'const r = a.b(1)\nconst s = axb(2)\n'
  })
  const slash = await search(folder.dir, { query: 'profesor/' })
  assert.equal(slash.ok, true)
  assert.deepEqual(slash.matches, [
    {
      path: 'docencia/views.py',
      line: 1,
      column: 34,
      text: "return render(request, 'docencia/profesor/listado.html')",
      ranges: [[33, 42]]
    }
  ])
  assert.equal(slash.files, 1)
  assert.equal(slash.total, 1)
  assert.equal(slash.truncated, false)

  const call = await search(folder.dir, { query: 'a.b(' })
  assert.deepEqual(call.matches.map((m: any) => [m.path, m.line, m.ranges]), [['calc.js', 1, [[10, 14]]]])
})

test('files ignored by .gitignore are not searched', async () => {
  const repo = makeRepo({
    '.gitignore': 'node_modules/\n*.log\n',
    'app.py': 'aguja = 1\n',
    'node_modules/lib/index.js': 'aguja\n'
  })
  writeFileSync(join(repo.dir, 'debug.log'), 'aguja\n')
  const res = await search(repo.dir, { query: 'aguja' })
  assert.deepEqual(res.matches.map((m: any) => m.path), ['app.py'])
})

test('hidden files and folders are searched, but never .git nor what .gitignore leaves out', async () => {
  const repo = makeRepo({
    '.gitignore': '.venv/\n',
    '.github/workflows/ci.yml': 'run: aguja\n',
    '.env.example': 'AGUJA=1\n',
    '.venv/lib/site.py': 'aguja\n',
    'app.py': 'aguja = 1\n'
  })
  writeFileSync(join(repo.dir, '.git', 'description'), 'aguja\n')
  const wt = makeWorktree(repo)
  for (const dir of [repo.dir, wt.dir]) {
    const res = await search(dir, { query: 'aguja' })
    assert.deepEqual(res.matches.map((m: any) => m.path), ['.env.example', '.github/workflows/ci.yml', 'app.py'], dir)
  }
  // The linked worktree's `.git` is a file (`gitdir: …`): it is no coincidencia either.
  const gitdir = await search(wt.dir, { query: 'gitdir' })
  assert.deepEqual(gitdir.matches, [])
})

test('binary files are skipped', async () => {
  const folder = makeFolder({ 'texto.txt': 'aguja\n' })
  writeFileSync(join(folder.dir, 'imagen.bin'), Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from('aguja\n')]))
  const res = await search(folder.dir, { query: 'aguja' })
  assert.deepEqual(res.matches.map((m: any) => m.path), ['texto.txt'])
})

test('the search stops at the limit and says there are more', async () => {
  const lines = Array.from({ length: 30 }, (_, i) => `aguja ${i}`).join('\n')
  const folder = makeFolder({ 'a.txt': lines, 'b.txt': lines })
  const res = await search(folder.dir, { query: 'aguja', limit: 25 })
  assert.equal(res.ok, true)
  assert.equal(res.total, 25)
  assert.equal(res.matches.length, 25)
  assert.equal(res.truncated, true)

  const exact = await search(folder.dir, { query: 'aguja', limit: 60 })
  assert.equal(exact.total, 60)
  assert.equal(exact.files, 2)
  assert.equal(exact.truncated, false)
})

test('without a limit the search returns at most 1000 coincidencias', async () => {
  const folder = makeFolder({ 'muchas.txt': 'aguja\n'.repeat(1500) })
  const res = await search(folder.dir, { query: 'aguja' })
  assert.equal(res.total, 1000)
  assert.equal(res.truncated, true)
})

test('a long line is trimmed around the coincidencia, with … where it was cut', async () => {
  const line = 'x'.repeat(5000) + 'aguja' + 'y'.repeat(5000)
  const folder = makeFolder({ 'min.js': `${line}\n` })
  const res = await search(folder.dir, { query: 'aguja' })
  const [m] = res.matches
  assert.equal(m.column, 5001)
  assert.ok(m.text.length <= 242, `text of ${m.text.length} characters`)
  assert.ok(m.text.startsWith('…x') && m.text.endsWith('y…'))
  const [[start, end]] = m.ranges
  assert.equal(m.text.slice(start, end), 'aguja')
})

test('content and paths with accents and ñ are found and reported right', async () => {
  const folder = makeFolder({ 'docencia/años/señal ú.py': '# Ñandú: año\nseñal = "canción ñandú"\n' })
  const res = await search(folder.dir, { query: 'ñandú' })
  assert.deepEqual(res.matches, [
    { path: 'docencia/años/señal ú.py', line: 1, column: 3, text: '# Ñandú: año', ranges: [[2, 7]] },
    { path: 'docencia/años/señal ú.py', line: 2, column: 18, text: 'señal = "canción ñandú"', ranges: [[17, 22]] }
  ])
})

test('an empty consulta answers with no coincidencias and no error', async () => {
  const folder = makeFolder({ 'a.txt': 'aguja\n' })
  for (const query of ['', '   ']) {
    assert.deepEqual(await search(folder.dir, { query }), { ok: true, matches: [], files: 0, total: 0, truncated: false })
  }
})

test('cancelling a search kills ripgrep and answers that it was cancelled', async () => {
  const folder = makeFolder()
  for (let i = 0; i < 400; i++) folder.write(`f${i}.txt`, 'aguja\n'.repeat(200))
  const controller = new AbortController()
  const pending = searchFolder(folder.dir, { query: 'aguja' }, controller.signal)
  controller.abort()
  assert.deepEqual(await pending, { ok: false, error: 'Búsqueda cancelada.' })
  // A search that is already cancelled never starts.
  assert.deepEqual(await searchFolder(folder.dir, { query: 'aguja' }, AbortSignal.abort()), { ok: false, error: 'Búsqueda cancelada.' })
})

test('Cc distinguishes `Profesor` from `profesor`; without it both are found', async () => {
  const folder = makeFolder({ 'a.py': 'Profesor = 1\nprofesor = 2\n' })
  const lines = (res: any) => res.matches.map((m: any) => m.line)
  assert.deepEqual(lines(await search(folder.dir, { query: 'Profesor' })), [1, 2])
  assert.deepEqual(lines(await search(folder.dir, { query: 'Profesor', caseSensitive: true })), [1])
  assert.deepEqual(lines(await search(folder.dir, { query: 'profesor', caseSensitive: true })), [2])
})

test('W finds `profesor` but not `profesores`', async () => {
  const folder = makeFolder({ 'a.py': 'profesores = []\nprofesor = 1\n' })
  const all = await search(folder.dir, { query: 'profesor' })
  assert.deepEqual(all.matches.map((m: any) => m.line), [1, 2])
  const whole = await search(folder.dir, { query: 'profesor', wholeWord: true })
  assert.deepEqual(whole.matches.map((m: any) => m.line), [2])
})

test('a regex like `render\\(.*listado` matches; the same text is literal without .*', async () => {
  const folder = makeFolder({ 'v.py': "return render(request, 'listado.html')\nrender(x)\n" })
  const regex = await search(folder.dir, { query: 'render\\(.*listado', regex: true })
  assert.deepEqual(regex.matches.map((m: any) => [m.line, m.ranges]), [[1, [[7, 31]]]])
  const literal = await search(folder.dir, { query: 'render\\(.*listado' })
  assert.deepEqual(literal.matches, [])
})

test('an invalid regex answers with a clear error instead of an empty list', async () => {
  const folder = makeFolder({ 'a.py': 'f(x)\n' })
  const res = await search(folder.dir, { query: 'f(', regex: true })
  assert.equal(res.ok, false)
  assert.ok(res.error.startsWith('Expresión regular inválida'), res.error)
  assert.ok(res.error.includes('f('), res.error)
})

test('with a partialId the first 50 coincidencias reach the asking tab before the answer, in path order', async () => {
  const lines = Array.from({ length: 70 }, (_, i) => `aguja ${i}`).join('\n')
  const folder = makeFolder({ 'b.py': lines, 'a.py': lines })
  const { worker } = await mountOn(folder.dir)
  try {
    const res: any = await worker.request('search', { query: 'aguja', partialId: 'p-1' } as any, { panel: 'search' })
    assert.equal(res.total, 140)
    const partials = worker.posts.filter((p) => p.event === 'search.partial')
    assert.equal(partials.length, 1)
    const first: any = partials[0].payload
    assert.equal(first.id, 'p-1')
    assert.equal(first.result.total, 50)
    assert.equal(first.result.truncated, true)
    const keys = first.result.matches.map((m: any) => `${m.path}:${String(m.line).padStart(3, '0')}`)
    assert.deepEqual(keys, [...keys].sort())
    assert.ok(partials[0].panel, 'posted to the asking tab only')
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('without a partialId the search posts nothing', async () => {
  const folder = makeFolder({ 'a.py': Array.from({ length: 70 }, () => 'aguja').join('\n') })
  const { worker } = await mountOn(folder.dir)
  try {
    await worker.request('search', { query: 'aguja' }, { panel: 'search' })
    assert.deepEqual(worker.posts, [])
  } finally {
    await worker.deactivate()
  }
})

test('the search document is never a coincidencia, in .git or in the hidden folder', async () => {
  const repo = makeRepo({ 'app.py': 'aguja\n' })
  const wt = makeWorktree(repo)
  for (const dir of [repo.dir, wt.dir]) {
    // Ctrl+Shift+F writes the document and opens it with editor.open.
    const { worker } = await mountOn(dir, { results: { 'editor.open': { opened: true } } })
    try {
      await worker.command('file-search.open', { query: 'aguja' })
      const res: any = await worker.request('search', { query: 'aguja' })
      assert.deepEqual(res.matches.map((m: any) => m.path), ['app.py'])
    } finally {
      await worker.deactivate()
    }
  }
})

test('without the bundled rg.exe the search uses the rg on the PATH', async () => {
  const folder = makeFolder({ 'a.py': 'aguja = 1\n' })
  const bin = makeFolder({})
  copyFileSync(BUNDLED_RIPGREP, join(bin.dir, 'rg.exe'))
  restoreRg = setBundledRipgrep(join(bin.dir, 'no-existe', 'rg.exe'))
  savedPath = process.env.PATH
  process.env.PATH = bin.dir
  const res = await search(folder.dir, { query: 'aguja' })
  assert.equal(res.ok, true)
  assert.deepEqual(res.matches.map((m: any) => [m.path, m.line]), [['a.py', 1]])
})

test('with no ripgrep at all the search answers a clear error, and the next one works', async () => {
  const folder = makeFolder({ 'a.py': 'aguja = 1\n' })
  const empty = makeFolder({})
  const { worker } = await mountOn(folder.dir)
  try {
    restoreRg = setBundledRipgrep(join(empty.dir, 'no-existe', 'rg.exe'))
    savedPath = process.env.PATH
    process.env.PATH = empty.dir
    const failed: any = await worker.request('search', { query: 'aguja' } as any)
    assert.equal(failed.ok, false)
    assert.match(failed.error, /No se encontró ripgrep/)
    restoreRg?.()
    restoreRg = null
    process.env.PATH = savedPath
    const ok: any = await worker.request('search', { query: 'aguja' } as any)
    assert.equal(ok.ok, true)
    assert.equal(ok.total, 1)
  } finally {
    await worker.deactivate()
  }
})

test('a failing search (invalid regex) does not stop the next one', async () => {
  const folder = makeFolder({ 'a.py': 'aguja = 1\n' })
  const { worker } = await mountOn(folder.dir)
  try {
    const bad: any = await worker.request('search', { query: '(', regex: true } as any)
    assert.equal(bad.ok, false)
    const ok: any = await worker.request('search', { query: 'aguja' } as any)
    assert.equal(ok.ok, true)
    assert.equal(ok.total, 1)
  } finally {
    await worker.deactivate()
  }
})

// Globs passed to ripgrep (`mask`): the tab sends baseMask(...) or exactMask(...) from type-filter.ts.
const MASK_FILES = {
  'docencia/urls.py': 'path = "profesor"\n',
  'docencia/views.py': 'class profesor: pass\n',
  'docencia/listado.html': '<p>profesor</p>\n',
  'static/app.js': 'var profesor = 1\n',
  'static/app.min.js': 'var profesor=1\n',
  'notas/leeme.md': 'profesor\n'
}

async function pathsFor(mask: { enabled: boolean; text: string }): Promise<string[]> {
  const folder = makeFolder(MASK_FILES)
  const res = await search(folder.dir, { query: 'profesor', mask: mask.enabled ? parseMask(mask.text) : null })
  assert.equal(res.ok, true)
  return res.matches.map((m: any) => m.path).sort()
}

test('a simple máscara limits the search by extension or by file name', async () => {
  assert.deepEqual(await pathsFor({ enabled: true, text: '*.py' }), ['docencia/urls.py', 'docencia/views.py'])
  assert.deepEqual(await pathsFor({ enabled: true, text: 'urls.py' }), ['docencia/urls.py'])
})

test('several máscaras separated by commas add up', async () => {
  assert.deepEqual(await pathsFor({ enabled: true, text: '*.py, *.html' }), [
    'docencia/listado.html',
    'docencia/urls.py',
    'docencia/views.py'
  ])
})

test('a negated máscara leaves files out', async () => {
  assert.deepEqual(await pathsFor({ enabled: true, text: '*.js, !*.min.js' }), ['static/app.js'])
  assert.deepEqual(await pathsFor({ enabled: true, text: '!*.js, !*.md' }), [
    'docencia/listado.html',
    'docencia/urls.py',
    'docencia/views.py'
  ])
})

test('a disabled máscara searches every file', async () => {
  assert.equal((await pathsFor({ enabled: false, text: '*.py' })).length, 6)
})

test('the exact search of the selector de tipos: types in any case, .env files, Dockerfile, and negatives still win', async () => {
  const folder = makeFolder({
    ...MASK_FILES,
    'docencia/Modelos.PY': 'profesor\n',
    '.env.example': 'PROFESOR=1\n',
    'deploy/Dockerfile': '# profesor\n',
    'ops/dockerfile.dev': '# profesor\n',
    'Config/.ENV': 'PROFESOR=1\n',
    'tests/test_urls.py': 'profesor\n'
  })
  const paths = async (mask: string[] | null) => {
    const res = await search(folder.dir, { query: 'profesor', mask })
    assert.equal(res.ok, true)
    return res.matches.map((m: any) => m.path).sort()
  }
  const sel = { excludeMinified: true, custom: '!tests/*' }
  assert.deepEqual(await paths(exactMask({ ...sel, types: ['python', 'Dockerfile'] })), [
    'deploy/Dockerfile',
    'docencia/Modelos.PY',
    'docencia/urls.py',
    'docencia/views.py',
    'ops/dockerfile.dev'
  ])
  assert.deepEqual(await paths(exactMask({ ...sel, types: ['text', 'javascript'] })), ['.env.example', 'Config/.ENV', 'static/app.js'])
  // The base search: only the negatives.
  assert.equal((await paths(baseMask({ ...sel, types: ['python'] }))).includes('static/app.min.js'), false)
  assert.equal((await paths(baseMask({ ...sel, types: ['python'] }))).includes('tests/test_urls.py'), false)
})
