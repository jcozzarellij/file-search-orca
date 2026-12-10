import { assert, test } from 'orca/testing'
import { symbolsIn, tokenAt } from './tokens.ts'

/** The column (1-based) of the first `needle` in `line`, plus `inside` characters. */
function col(line: string, needle: string, inside = 0): number {
  const i = line.indexOf(needle)
  if (i < 0) throw new Error(`${needle} not in ${line}`)
  return i + 1 + inside
}

test('a path between double quotes is a path token, whichever character the cursor is on', () => {
  const line = `    return render(request, "docencia/listado.html", ctx)`
  for (const inside of [0, 5, 20]) {
    assert.deepEqual(tokenAt(line, col(line, 'docencia', inside)), {
      kind: 'path',
      text: 'docencia/listado.html',
      start: line.indexOf('docencia'),
      end: line.indexOf('docencia') + 'docencia/listado.html'.length
    })
  }
})

test('a path between single quotes, also inside a double-quoted HTML attribute', () => {
  const line = `<link href="{% static 'css/app.css' %}" rel="stylesheet">`
  assert.deepEqual(tokenAt(line, col(line, 'app.css')), { kind: 'path', text: 'css/app.css', start: 23, end: 34 })
  const include = `{% include 'base.html' %}`
  assert.equal(tokenAt(include, col(include, 'base'))?.text, 'base.html')
  assert.equal(tokenAt(include, col(include, 'base'))?.kind, 'path')
})

test('a path from the root keeps its leading slash', () => {
  const line = `<script src="/static/js/main.js"></script>`
  assert.equal(tokenAt(line, col(line, 'main'))?.text, '/static/js/main.js')
})

test('a quoted string without an extension, or a dotted module name, is no token', () => {
  for (const [line, needle] of [
    [`return redirect('docencia/listado')`, 'listado'],
    [`    'django.contrib.admin',`, 'contrib'],
    [`VERSION = '1.0'`, '1.0'],
    [`title = "Hola"`, 'Hola']
  ]) {
    assert.equal(tokenAt(line, col(line, needle, 1)), null, line)
  }
})

test('the Python identifier under the cursor is a symbol token', () => {
  const line = `from docencia.views import ProfesorView, paginador`
  assert.deepEqual(tokenAt(line, col(line, 'ProfesorView', 3)), { kind: 'symbol', text: 'ProfesorView', start: 27, end: 39 })
  assert.equal(tokenAt(line, col(line, 'paginador'))?.text, 'paginador')
  // The caret right after the last character still means the identifier.
  assert.equal(tokenAt(line, col(line, 'paginador', 'paginador'.length))?.text, 'paginador')
  const call = `    path('', ProfesorView.as_view(), name='año_lista'),`
  assert.equal(tokenAt(call, col(call, 'as_view', 2))?.text, 'as_view')
  assert.equal(tokenAt(call, col(call, '.as_view'))?.text, 'ProfesorView', 'the caret before the dot ends ProfesorView')
})

test('the cursor outside any token, on a keyword or on a number gives null', () => {
  const line = `    def listar(self, n=10):  # comentario`
  assert.equal(tokenAt(line, 2), null, 'indentation')
  assert.equal(tokenAt(line, col(line, 'def', 1)), null, 'keyword')
  assert.equal(tokenAt(line, col(line, '10', 1)), null, 'number')
  assert.equal(tokenAt(line, col(line, '):', 1)), null, 'punctuation')
  assert.equal(tokenAt(line, 0), null)
  assert.equal(tokenAt(line, line.length + 5), null)
  assert.equal(tokenAt('', 1), null)
})

test('a quoted path with spaces is a path token, but words between two strings are not', () => {
  const line = `    return render(request, 'mis docs/año 1/listado final.html', ctx)`
  for (const needle of ['mis', 'año', 'final']) {
    assert.deepEqual(tokenAt(line, col(line, needle, 1)), {
      kind: 'path',
      text: 'mis docs/año 1/listado final.html',
      start: line.indexOf('mis'),
      end: line.indexOf('mis') + 'mis docs/año 1/listado final.html'.length
    }, needle)
  }
  const between = `x = 'a.html' + obj.html + 'b.html'`
  assert.deepEqual(tokenAt(between, col(between, 'obj', 1))?.kind, 'symbol')
})
test('outside a Python file only paths count: an identifier is no token', () => {
  const line = `{% include 'base.html' %} {{ ProfesorView }}`
  assert.equal(tokenAt(line, col(line, 'ProfesorView', 2), { symbols: false }), null)
  assert.equal(tokenAt(line, col(line, 'base', 1), { symbols: false })?.kind, 'path')
  assert.equal(tokenAt(line, col(line, 'ProfesorView', 2))?.kind, 'symbol')
})

test('Python symbols count only in the Vista previa of a .py file', () => {
  assert.equal(symbolsIn('docencia/views.py'), true)
  assert.equal(symbolsIn('docencia/VIEWS.PY'), true)
  assert.equal(symbolsIn('templates/listado.html'), false)
  assert.equal(symbolsIn('static/app.js'), false)
})