import { assert, test } from 'orca/testing'
import { FILE_TYPE_GROUPS, fileLook, fileTypeById, fileTypeOf, typeGlobs } from './file-types.ts'
import { globMatches } from './type-filter.ts'

const idOf = (path: string) => fileTypeOf(path)?.id ?? null

test('a path with a known extension belongs to its group, whatever the case', () => {
  assert.equal(idOf('docencia/views.py'), 'python')
  assert.equal(idOf('stubs/x.pyi'), 'python')
  assert.equal(idOf('templates/listado.html'), 'html')
  assert.equal(idOf('a/b/App.TSX'), 'javascript')
  assert.equal(idOf('estilos/base.scss'), 'css')
  assert.equal(idOf('package.json'), 'json')
  assert.equal(idOf('README.md'), 'markdown')
  assert.equal(idOf('config/settings.yaml'), 'text')
  assert.equal(idOf('db/schema.sql'), 'sql')
  assert.equal(idOf('static/app.min.js'), 'javascript')
})

test('an unknown extension is a type of its own, named as written', () => {
  const vue = fileTypeOf('src/App.vue')!
  assert.equal(vue.id, '.vue')
  assert.equal(vue.name, '.vue')
  assert.deepEqual(vue.extensions, ['vue'])
  assert.equal(vue.known, false)
  assert.equal(idOf('X.VUE'), '.vue')
})

test('.env files and .editorconfig are Texto y config; Dockerfile and Makefile are types of their own', () => {
  assert.equal(idOf('.env'), 'text')
  assert.equal(idOf('backend/.env.example'), 'text')
  assert.equal(idOf('.env.local'), 'text')
  assert.equal(idOf('.editorconfig'), 'text')
  assert.equal(fileTypeOf('Dockerfile')?.name, 'Dockerfile')
  assert.equal(idOf('deploy/Dockerfile'), 'Dockerfile')
  assert.equal(idOf('Makefile'), 'Makefile')
})

test('special file names are typed whatever their case; Dockerfile.* is a Dockerfile', () => {
  assert.equal(idOf('Config/.ENV'), 'text')
  assert.equal(idOf('.Editorconfig'), 'text')
  assert.equal(idOf('ops/dockerfile'), 'Dockerfile')
  assert.equal(idOf('ops/Dockerfile.dev'), 'Dockerfile')
  assert.equal(idOf('makefile'), 'Makefile')
  assert.equal(idOf('GNUmakefile'), null)
})

test('the globs of a type match exactly the paths fileTypeOf gives that type', () => {
  const paths = ['.env', '.ENV.local', 'a/.editorconfig', '.EditorConfig', 'Dockerfile', 'dockerfile', 'ops/Dockerfile.dev',
    'DOCKERFILE.prod', 'Makefile', 'MAKEFILE', 'x.py', 'X.PY', 'notes.txt', 'LICENSE', 'Dockerfiles', 'my.Dockerfile']
  for (const id of ['text', 'Dockerfile', 'Makefile', 'python']) {
    for (const path of paths) {
      const byGlob = typeGlobs([id]).some((g) => globMatches(g, path))
      assert.equal(byGlob, idOf(path) === id, `${id} ${path}`)
    }
  }
})

test('other files without extension have no type', () => {
  assert.equal(idOf('LICENSE'), null)
  assert.equal(idOf('.gitignore'), null)
  assert.equal(idOf('bin/manage'), null)
  assert.equal(idOf('carpeta.v2/archivo'), null)
})

test('the known groups follow the design table', () => {
  assert.deepEqual(
    FILE_TYPE_GROUPS.map((g) => [g.id, g.name, g.extensions.join(' ')]),
    [
      ['python', 'Python', 'py pyi'],
      ['html', 'HTML', 'html htm'],
      ['javascript', 'JavaScript / TS', 'js mjs cjs jsx ts tsx'],
      ['css', 'CSS', 'css scss sass less'],
      ['json', 'JSON', 'json'],
      ['markdown', 'Markdown', 'md'],
      ['text', 'Texto y config', 'txt yml yaml ini toml cfg conf env'],
      ['sql', 'SQL', 'sql']
    ]
  )
})

test('every path gets an icon and a color for each theme; files without type get the generic one', () => {
  const py = fileLook('a.py')
  assert.ok(py.icon)
  assert.match(py.color.dark, /^#[0-9a-f]{6}$/)
  assert.match(py.color.light, /^#[0-9a-f]{6}$/)
  assert.notEqual(py.color.dark, fileLook('a.html').color.dark)
  assert.deepEqual(fileLook('LICENSE'), fileLook('App.vue'))
  assert.equal(fileLook('LICENSE').icon, 'file')
})

test('a type id reads back as its type, also for types not in the table', () => {
  assert.equal(fileTypeById('python')?.name, 'Python')
  assert.equal(fileTypeById('.vue')?.name, '.vue')
  assert.equal(fileTypeById('Makefile')?.name, 'Makefile')
  assert.equal(fileTypeById(''), null)
  assert.equal(fileTypeById('no-such-group'), null)
})

test('types become ripgrep globs that match their files in any case', () => {
  assert.deepEqual(typeGlobs(['python']), ['*.[pP][yY]', '*.[pP][yY][iI]'])
  assert.deepEqual(typeGlobs(['.vue']), ['*.[vV][uU][eE]'])
  assert.deepEqual(typeGlobs(['no-such-group']), [])
})
