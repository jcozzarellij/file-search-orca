// The `resolveTarget` handler for paths: the real ripgrep (`rg --files`) over a
// mini Django project in a temp folder.
import { afterEach, assert, test } from 'orca/testing'
import { cleanupTemps, makeFolder, makeRepo, mountOn } from './helpers.ts'

afterEach(cleanupTemps)

async function resolve(dir: string, input: Record<string, unknown>): Promise<any> {
  const { worker } = await mountOn(dir)
  try {
    const res: any = await worker.request('resolveTarget', input as any)
    assert.deepEqual(worker.refusals, [])
    return res
  } finally {
    await worker.deactivate()
  }
}

const django = (): ReturnType<typeof makeFolder> =>
  makeFolder({
    'manage.py': 'import os\n',
    'docencia/views.py': "render(request, 'docencia/listado.html')\n",
    'docencia/templates/docencia/listado.html': '<h1>Listado</h1>\n',
    'docencia/static/docencia/css/app.css': 'body {}\n',
    'templates/base.html': '<html></html>\n',
    'alumnos/templates/base.html': '<html></html>\n',
    'alumnos/static/base.html': 'no es un template\n',
    'config/settings.py': 'DEBUG = True\n'
  })

test('a template path is found under a templates/ folder', async () => {
  const res = await resolve(django().dir, { kind: 'path', text: 'docencia/listado.html' })
  assert.deepEqual(res, { ok: true, targets: [{ path: 'docencia/templates/docencia/listado.html', line: 1, column: 1 }] })
})

test('a static path is found under a static/ folder', async () => {
  const res = await resolve(django().dir, { kind: 'path', text: 'docencia/css/app.css', from: 'docencia/templates/docencia/listado.html' })
  assert.deepEqual(res, { ok: true, targets: [{ path: 'docencia/static/docencia/css/app.css', line: 1, column: 1 }] })
})

test('a path from the root wins over templates/ and static/, with or without a leading slash', async () => {
  const folder = django()
  for (const text of ['config/settings.py', '/config/settings.py', './config/settings.py']) {
    const res = await resolve(folder.dir, { kind: 'path', text })
    assert.deepEqual(res, { ok: true, targets: [{ path: 'config/settings.py', line: 1, column: 1 }] }, text)
  }
  folder.write('base.html', 'raíz\n')
  const root = await resolve(folder.dir, { kind: 'path', text: 'base.html' })
  assert.deepEqual(root.targets, [{ path: 'base.html', line: 1, column: 1 }])
})

test('a path under several templates/ folders gives every Destino, and templates/ win over static/', async () => {
  const res = await resolve(django().dir, { kind: 'path', text: 'base.html' })
  assert.deepEqual(res, {
    ok: true,
    targets: [
      { path: 'alumnos/templates/base.html', line: 1, column: 1 },
      { path: 'templates/base.html', line: 1, column: 1 }
    ]
  })
})

test('a path that exists nowhere, or climbs out of the workspace, gives no Destino', async () => {
  const folder = django()
  for (const text of ['docencia/no-existe.html', '../fuera.html', 'listado.html']) {
    const res = await resolve(folder.dir, { kind: 'path', text })
    assert.deepEqual(res, { ok: true, targets: [] }, text)
  }
})

test('an unknown kind is a failure, not an exception', async () => {
  const res = await resolve(django().dir, { kind: 'otra', text: 'x' })
  assert.equal(res.ok, false)
})

test('a path in a hidden folder is a Destino, and nothing under .git is', async () => {
  const repo = makeRepo({ '.github/workflows/ci.yml': 'on: push\n', 'app.py': '' })
  const res = await resolve(repo.dir, { kind: 'path', text: '.github/workflows/ci.yml' })
  assert.deepEqual(res, { ok: true, targets: [{ path: '.github/workflows/ci.yml', line: 1, column: 1 }] })
  assert.deepEqual(await resolve(repo.dir, { kind: 'path', text: 'description' }), { ok: true, targets: [] })
  assert.deepEqual(await resolve(repo.dir, { kind: 'path', text: '.git/HEAD' }), { ok: true, targets: [] })
})