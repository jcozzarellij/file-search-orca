// The `preview` handler: the lines around a coincidencia, on real files.
import { afterEach, assert, test } from 'orca/testing'
import { cleanupTemps, makeFolder, mountOn } from './helpers.ts'
import { highlightLines } from '../src/shared/highlight.ts'

afterEach(cleanupTemps)

async function preview(dir: string, input: Record<string, unknown>): Promise<any> {
  const { worker } = await mountOn(dir)
  try {
    const res: any = await worker.request('preview', input as any)
    assert.deepEqual(worker.refusals, [])
    return res
  } finally {
    await worker.deactivate()
  }
}

const numbered = (n: number): string => Array.from({ length: n }, (_, i) => `línea ${i + 1}`).join('\n') + '\n'

test('preview returns the range around the line, in a path with spaces and ñ', async () => {
  const folder = makeFolder({ 'docencia/vistas año/views.py': numbered(20) })
  const res = await preview(folder.dir, { path: 'docencia/vistas año/views.py', line: 10, before: 2, after: 3 })
  assert.equal(res.ok, true)
  assert.equal(res.first, 8)
  assert.deepEqual(res.lines, ['línea 8', 'línea 9', 'línea 10', 'línea 11', 'línea 12', 'línea 13'])
  assert.equal(res.atStart, false)
  assert.equal(res.atEnd, false)
})

test('preview clamps at the start and at the end of the file', async () => {
  const folder = makeFolder({ 'a.txt': numbered(5) })
  const start: any = await preview(folder.dir, { path: 'a.txt', line: 2, before: 10, after: 1 })
  assert.equal(start.first, 1)
  assert.deepEqual(start.lines, ['línea 1', 'línea 2', 'línea 3'])
  assert.equal(start.atStart, true)
  assert.equal(start.atEnd, false)
  const end: any = await preview(folder.dir, { path: 'a.txt', line: 5, before: 1, after: 10 })
  assert.equal(end.first, 4)
  assert.deepEqual(end.lines, ['línea 4', 'línea 5'])
  assert.equal(end.atEnd, true)
})

test('preview handles CRLF and a file without a final line break', async () => {
  const folder = makeFolder({ 'a.txt': 'uno\r\ndos\r\ntres' })
  const res = await preview(folder.dir, { path: 'a.txt', line: 2, before: 5, after: 5 })
  assert.deepEqual(res.lines, ['uno', 'dos', 'tres'])
  assert.equal(res.atEnd, true)
})

test('preview caps the number of lines and cuts very long lines', async () => {
  const folder = makeFolder({ 'big.txt': numbered(3000), 'long.txt': 'x'.repeat(5000) + '\n' })
  const big = await preview(folder.dir, { path: 'big.txt', line: 1500, before: 1000, after: 1000 })
  assert.equal(big.ok, true)
  assert.ok(big.lines.length <= 400, `got ${big.lines.length} lines`)
  assert.ok(big.first <= 1500 && big.first + big.lines.length > 1500, 'the requested line stays inside')
  const long = await preview(folder.dir, { path: 'long.txt', line: 1, before: 0, after: 0 })
  assert.ok(long.lines[0].length <= 1001)
  assert.ok(long.lines[0].endsWith('…'))
})

test('preview refuses a path outside the workspace, a missing file and a binary file', async () => {
  const folder = makeFolder({ 'a.txt': 'x\n', 'bin.dat': 'ab\u0000cd\n' })
  for (const path of ['../secreto.txt', 'C:\\Windows\\win.ini', '/etc/passwd', 'sub/../../x', '']) {
    const res = await preview(folder.dir, { path, line: 1, before: 1, after: 1 })
    assert.equal(res.ok, false, path)
  }
  assert.equal((await preview(folder.dir, { path: 'nada.txt', line: 1, before: 1, after: 1 })).ok, false)
  assert.equal((await preview(folder.dir, { path: 'bin.dat', line: 1, before: 1, after: 1 })).ok, false)
})

test('preview gives the colour state its first line starts in (inside a docstring)', async () => {
  const folder = makeFolder({ 'app/views.py': 'def f():\n    """Docstring\n    larga\n    """\n    return 1\n' })
  const res = await preview(folder.dir, { path: 'app/views.py', line: 3, before: 0, after: 2 })
  assert.equal(res.ok, true)
  const { tokens } = highlightLines('python', res.lines, res.state)
  assert.deepEqual(tokens[0].map((t) => t.scope), ['string.quoted.docstring'])
  assert.deepEqual(tokens[1].map((t) => t.scope), ['string.quoted.docstring'])
  assert.deepEqual(tokens[2].map((t) => t.scope), ['keyword.control', 'constant.numeric'])
  const start: any = await preview(folder.dir, { path: 'app/views.py', line: 1, before: 0, after: 0 })
  assert.equal(start.state, '')
})
