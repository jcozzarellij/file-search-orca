// The `resolveTarget` handler for Python symbols: the imports of the clicked
// file first, then a search of the whole workspace, over a mini Django project
// in a temp folder (the real ripgrep).
import { afterEach, assert, test } from 'orca/testing'
import { cleanupTemps, makeFolder, mountOn } from './helpers.ts'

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

const symbol = (dir: string, text: string, from: string | null) => resolve(dir, { kind: 'symbol', text, from })

const django = (): ReturnType<typeof makeFolder> =>
  makeFolder({
    'manage.py': 'import os\n',
    'docencia/__init__.py': '',
    'docencia/views.py': [
      'from django.views import View',
      '',
      '',
      'class ProfesorView(View):',
      '    pass',
      ''
    ].join('\n'),
    'docencia/urls.py': [
      'from docencia.views import ProfesorView',
      'from comun.paginacion import paginador as paginar',
      'from .formularios import AlumnoForm',
      '',
      'urlpatterns = [ProfesorView.as_view(), paginar, AlumnoForm]',
      ''
    ].join('\n'),
    'docencia/formularios.py': 'class AlumnoForm:\n    pass\n',
    'comun/__init__.py': '',
    'comun/paginacion/__init__.py': [
      '"""Paginación."""',
      '',
      'def paginador(qs, n=20):',
      '    return qs[:n]',
      ''
    ].join('\n'),
    'otros/views.py': 'class ProfesorView:\n    pass\n'
  })

test('a symbol imported with an absolute from-import opens its definition in that module', async () => {
  const res = await symbol(django().dir, 'ProfesorView', 'docencia/urls.py')
  assert.deepEqual(res, { ok: true, targets: [{ path: 'docencia/views.py', line: 4, column: 7 }] })
})

test('a symbol imported with `as` is looked up by its original name, also in a package __init__.py', async () => {
  const res = await symbol(django().dir, 'paginar', 'docencia/urls.py')
  assert.deepEqual(res, { ok: true, targets: [{ path: 'comun/paginacion/__init__.py', line: 3, column: 5 }] })
})

test('a symbol imported with a relative import is found next to the clicked file', async () => {
  const folder = django()
  folder.write('otros/formularios.py', 'class AlumnoForm:\n    pass\n')
  const res = await symbol(folder.dir, 'AlumnoForm', 'docencia/urls.py')
  assert.deepEqual(res, { ok: true, targets: [{ path: 'docencia/formularios.py', line: 1, column: 7 }] })
})

test('imports split over parentheses, `import a.b as c` and `from .. import x` are understood', async () => {
  const folder = django()
  folder.write('docencia/api/vistas.py', [
    'import comun.paginacion as pag',
    'from ..views import (',
    '    ProfesorView,  # la vista',
    ')',
    'from .. import formularios',
    ''
  ].join('\n'))
  const from = 'docencia/api/vistas.py'
  assert.deepEqual((await symbol(folder.dir, 'ProfesorView', from)).targets, [{ path: 'docencia/views.py', line: 4, column: 7 }])
  assert.deepEqual((await symbol(folder.dir, 'pag', from)).targets, [{ path: 'comun/paginacion/__init__.py', line: 1, column: 1 }])
  assert.deepEqual((await symbol(folder.dir, 'formularios', from)).targets, [{ path: 'docencia/formularios.py', line: 1, column: 1 }])
})

test('a symbol that is not imported is searched in every .py of the workspace', async () => {
  const folder = django()
  folder.write('docencia/templates/docencia/paginador.py.html', 'def paginador(): no es Python\n')
  folder.write('docencia/admin.py', 'admin.register(paginador)\n')
  const res = await symbol(folder.dir, 'paginador', 'docencia/admin.py')
  assert.deepEqual(res, { ok: true, targets: [{ path: 'comun/paginacion/__init__.py', line: 3, column: 5 }] })
})

test('an import that leads nowhere falls back to the global search', async () => {
  const res = await symbol(django().dir, 'paginador', null)
  assert.deepEqual(res.targets, [{ path: 'comun/paginacion/__init__.py', line: 3, column: 5 }])
  const missing = await symbol(django().dir, 'View', 'docencia/views.py')
  assert.deepEqual(missing, { ok: true, targets: [] })
})

test('a symbol defined in several files gives every Destino, in path order', async () => {
  const folder = django()
  folder.write('otros/mixins.py', 'class Base:\n    async def ProfesorView(self):\n        pass\n')
  const res = await symbol(folder.dir, 'ProfesorView', 'manage.py')
  assert.deepEqual(res, {
    ok: true,
    targets: [
      { path: 'docencia/views.py', line: 4, column: 7 },
      { path: 'otros/mixins.py', line: 2, column: 15 },
      { path: 'otros/views.py', line: 1, column: 7 }
    ]
  })
})

test('a symbol defined nowhere, or text that is not an identifier, gives no Destino', async () => {
  const folder = django()
  for (const text of ['NoExiste', 'a.b', 'Profesor View', 'ProfesorVie']) {
    assert.deepEqual(await symbol(folder.dir, text, 'docencia/urls.py'), { ok: true, targets: [] }, text)
  }
})

test('a symbol clicked in a file that is not .py gives no Destino', async () => {
  const folder = django()
  folder.write('templates/docencia/listado.html', '{{ ProfesorView }}\n')
  const res = await symbol(folder.dir, 'ProfesorView', 'templates/docencia/listado.html')
  assert.deepEqual(res, { ok: true, targets: [] })
})