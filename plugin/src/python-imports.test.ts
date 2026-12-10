import { assert, test } from 'orca/testing'
import { definitionColumn, importOrigins, moduleFiles } from './python-imports.ts'

test('from-imports, `as`, star imports and plain imports bind the clicked name to their module', () => {
  const source = [
    'from docencia.views import ProfesorView',
    'from comun.paginacion import paginador as paginar',
    'from .formularios import *',
    'import comun.utilidades as util, os',
    ''
  ].join('\n')
  assert.deepEqual(importOrigins(source, 'ProfesorView'), [
    { module: 'docencia.views', name: 'ProfesorView' },
    { module: '.formularios', name: 'ProfesorView' },
    { module: 'os', name: 'ProfesorView' }
  ])
  assert.deepEqual(importOrigins(source, 'paginar'), [
    { module: 'comun.paginacion', name: 'paginador' },
    { module: '.formularios', name: 'paginar' },
    { module: 'os', name: 'paginar' }
  ])
  assert.deepEqual(importOrigins(source, 'util'), [
    { module: '.formularios', name: 'util' },
    { module: 'comun.utilidades', name: null },
    { module: 'os', name: 'util' }
  ])
})

test('imports over parentheses and backslashes are read whole; comments are not imports', () => {
  const source = ['from ..views import (', '    ProfesorView,  # la vista', '    AlumnoView,', ')', 'from a \\', '    import b', '# from x import AlumnoView', ''].join('\n')
  assert.deepEqual(importOrigins(source, 'AlumnoView'), [{ module: '..views', name: 'AlumnoView' }])
  assert.deepEqual(importOrigins(source, 'b'), [{ module: 'a', name: 'b' }])
})

test('a module maps to its .py or package __init__.py, at the root, under src/ or next to the importer', () => {
  const files = ['docencia/views.py', 'comun/paginacion/__init__.py', 'src/app/models.py', 'docencia/api/vistas.py', 'docencia/__init__.py']
  assert.deepEqual(moduleFiles('docencia.views', null, files), ['docencia/views.py'])
  assert.deepEqual(moduleFiles('comun.paginacion', null, files), ['comun/paginacion/__init__.py'])
  assert.deepEqual(moduleFiles('app.models', null, files), ['src/app/models.py'])
  assert.deepEqual(moduleFiles('..views', 'docencia/api/vistas.py', files), ['docencia/views.py'])
  assert.deepEqual(moduleFiles('..', 'docencia/api/vistas.py', files), ['docencia/__init__.py'])
  assert.deepEqual(moduleFiles('.views', null, files), [])
  assert.deepEqual(moduleFiles('no.existe', null, files), [])
})

test('a definition line gives the column of its name; other lines give 0', () => {
  assert.equal(definitionColumn('class ProfesorView(View):', 'ProfesorView'), 7)
  assert.equal(definitionColumn('    async def paginador(qs):', 'paginador'), 15)
  assert.equal(definitionColumn('def paginador_x():', 'paginador'), 0)
  assert.equal(definitionColumn('x = ProfesorView', 'ProfesorView'), 0)
})
