import { assert, test } from 'orca/testing'
import { highlightLines, languageOf, type Lang } from './highlight.ts'

/** Each coloured piece of every line as `scope text`, in order. */
function pieces(lang: Lang, source: string, state?: string): string[][] {
  const lines = source.split('\n')
  const { tokens } = highlightLines(lang, lines, state)
  return tokens.map((line, i) => line.map((t) => `${t.scope} ${lines[i].slice(t.start, t.end)}`))
}

test('python: keywords, definitions, parameters, strings, numbers and comments', () => {
  const [line] = pieces('python', 'def total(self, items, *, tax=0.5):  # suma')
  assert.deepEqual(line, [
    'storage.type.function def',
    'entity.name.function total',
    'variable.language.special.self self',
    'variable.parameter.function items',
    'variable.parameter.function tax',
    'constant.numeric 0.5',
    'comment.line # suma'
  ])
  const [cls] = pieces('python', "class Vista(TemplateView):")
  assert.deepEqual(cls, ['storage.type.class class', 'entity.name.type.class Vista', 'entity.name.type.class TemplateView'])
  const [flow] = pieces('python', "    if x is not None and f'{y}' in 'abc': return True")
  assert.deepEqual(flow, [
    'keyword.control if',
    'keyword.operator.logical is',
    'keyword.operator.logical not',
    'constant.language None',
    'keyword.operator.logical and',
    "string.quoted f'{y}'",
    'keyword.operator.logical in',
    "string.quoted 'abc'",
    'keyword.control return',
    'constant.language True'
  ])
})

test('python: decorators, calls, builtins and imports', () => {
  const out = pieces('python', '@login_required\nfrom django.db import models\nx = len(obj.save())')
  assert.deepEqual(out[0], ['entity.name.function.decorator @login_required'])
  assert.deepEqual(out[1], ['keyword.control.import from', 'keyword.control.import import'])
  assert.deepEqual(out[2], ['support.function.builtin len', 'entity.name.function save'])
})

test('python: docstrings and triple-quoted strings span lines', () => {
  const out = pieces('python', 'def f():\n    """Hace algo.\n\n    # no es comentario\n    """\n    s = r"""a\nb"""  # c')
  assert.deepEqual(out[1], ['string.quoted.docstring """Hace algo.'])
  assert.deepEqual(out[2], [])
  assert.deepEqual(out[3], ['string.quoted.docstring     # no es comentario'])
  assert.deepEqual(out[4], ['string.quoted.docstring     """'])
  assert.deepEqual(out[5], ['string.quoted r"""a'])
  assert.deepEqual(out[6], ['string.quoted b"""', 'comment.line # c'])
})

test('python: parameters over several lines', () => {
  const out = pieces('python', 'def f(\n    request,\n    pk: int = 3,\n):\n    request')
  assert.deepEqual(out[1], ['variable.parameter.function request'])
  assert.deepEqual(out[2], ['variable.parameter.function pk', 'support.type int', 'constant.numeric 3'])
  assert.deepEqual(out[4], [])
})

test('the state at the end of a window starts the next one', () => {
  const first = highlightLines('python', ['x = """abre'])
  const next = highlightLines('python', ['sigue', 'cierra""" + 1'], first.state)
  assert.deepEqual(next.tokens[0].map((t) => t.scope), ['string.quoted'])
  assert.deepEqual(next.tokens[1].map((t) => t.scope), ['string.quoted', 'constant.numeric'])
  assert.equal(highlightLines('python', ['x = 1']).state, '')
})

test('javascript and typescript: keywords, functions, classes, strings, regex and comments', () => {
  const out = pieces('ts', [
    "import { a } from './a'",
    'export async function load(url: string): Promise<void> {',
    '  const re = /a\\/b/g, n = 0x1F // fin',
    '  return new Foo(this.bar, `t ${n + 1} x`) /* c */',
    '}'
  ].join('\n'))
  assert.deepEqual(out[0], ['keyword.control.import import', 'variable.other.readwrite a', 'keyword.control.import from', "string.quoted './a'"])
  assert.deepEqual(out[1], [
    'keyword.control.export export',
    'storage.modifier.async async',
    'storage.type.function function',
    'entity.name.function load',
    'variable.parameter url',
    'support.type.primitive string',
    'entity.name.type Promise',
    'support.type.primitive void'
  ])
  assert.deepEqual(out[2], [
    'storage.type const',
    'variable.other.readwrite re',
    'string.regexp /a\\/b/g',
    'variable.other.readwrite n',
    'constant.numeric 0x1F',
    'comment.line // fin'
  ])
  assert.deepEqual(out[3], [
    'keyword.control return',
    'keyword.operator.new new',
    'entity.name.type Foo',
    'variable.language this',
    'variable.other.property bar',
    'string.template `t ',
    'punctuation.definition.template-expression ${',
    'variable.other.readwrite n',
    'constant.numeric 1',
    'punctuation.definition.template-expression }',
    'string.template  x`',
    'comment.block /* c */'
  ])
})

test('javascript: block comments and template strings span lines', () => {
  const out = pieces('js', '/* uno\ndos */ let x = `a\nb` + 2')
  assert.deepEqual(out[0], ['comment.block /* uno'])
  assert.deepEqual(out[1], ['comment.block dos */', 'storage.type let', 'variable.other.readwrite x', 'string.template `a'])
  assert.equal(highlightLines('js', ['let s = `abre']).state !== '', true)
})

test('jsx: tags, components, attributes and text children', () => {
  const out = pieces('jsx', [
    'return (',
    '  <div className="caja" onClick={() => go(1)}>',
    '    si for while',
    '    <Item n={2} />',
    '  </div>',
    ')'
  ].join('\n'))
  assert.deepEqual(out[1], [
    'punctuation.definition.tag <',
    'entity.name.tag div',
    'entity.other.attribute-name className',
    'string.quoted "caja"',
    'entity.other.attribute-name onClick',
    'entity.name.function go',
    'constant.numeric 1',
    'punctuation.definition.tag >'
  ])
  assert.deepEqual(out[2], [])
  assert.deepEqual(out[3], [
    'punctuation.definition.tag <',
    'support.class.component Item',
    'entity.other.attribute-name n',
    'constant.numeric 2',
    'punctuation.definition.tag />'
  ])
  assert.deepEqual(out[4], ['punctuation.definition.tag </', 'entity.name.tag div', 'punctuation.definition.tag >'])
})

test('typescript: a comparison is not a tag', () => {
  const [line] = pieces('ts', 'if (a < b && c > d) f<T>(x)')
  assert.ok(!line.some((p) => p.startsWith('entity.name.tag')), line.join(' | '))
})

test('css and scss: selectors, properties, values, at-rules and nesting', () => {
  const out = pieces('scss', [
    '@media (max-width: 600px) {',
    '  .caja > a:hover, #id {',
    '    color: #fff !important; // nota',
    '    margin: 0 auto;',
    '    &.activa { width: calc(100% - $ancho); }',
    '  }',
    '}'
  ].join('\n'))
  assert.deepEqual(out[0], ['keyword.control.at-rule @media', 'support.type.property-name max-width', 'constant.numeric 600', 'keyword.other.unit px'])
  assert.deepEqual(out[1], [
    'entity.other.attribute-name.class .caja',
    'entity.name.tag a',
    'entity.other.attribute-name.pseudo-class :hover',
    'entity.other.attribute-name.id #id'
  ])
  assert.deepEqual(out[2], [
    'support.type.property-name color',
    'constant.other.color #fff',
    'keyword.other.important !important',
    'comment.line // nota'
  ])
  assert.deepEqual(out[3], ['support.type.property-name margin', 'constant.numeric 0', 'support.constant.property-value auto'])
  assert.deepEqual(out[4], [
    'entity.other.attribute-name.parent-selector &',
    'entity.other.attribute-name.class .activa',
    'support.type.property-name width',
    'support.function calc',
    'constant.numeric 100',
    'keyword.other.unit %',
    'variable.scss $ancho'
  ])
})

test('json: keys, strings, numbers and constants', () => {
  const [line] = pieces('json', '{"a": "b", "n": -1.5e3, "t": true, "z": null}')
  assert.deepEqual(line, [
    'support.type.property-name "a"',
    'string.quoted "b"',
    'support.type.property-name "n"',
    'constant.numeric -1.5e3',
    'support.type.property-name "t"',
    'constant.language true',
    'support.type.property-name "z"',
    'constant.language null'
  ])
})

test('html and django templates', () => {
  const out = pieces('html', [
    '{% extends "base.html" %}{# nota #}',
    '<a href="{% url \'inicio\' %}" class=x>{{ user.name|title }} &amp;</a>',
    '<!-- uno',
    'dos -->',
    '{% comment %}',
    '<b>no</b>',
    '{% endcomment %}'
  ].join('\n'))
  assert.deepEqual(out[0], [
    'punctuation.section.embedded {%',
    'keyword.control extends',
    'string.quoted "base.html"',
    'punctuation.section.embedded %}',
    'comment.block {# nota #}'
  ])
  assert.deepEqual(out[1], [
    'punctuation.definition.tag <',
    'entity.name.tag a',
    'entity.other.attribute-name href',
    'string.quoted "',
    'punctuation.section.embedded {%',
    'keyword.control url',
    "string.quoted 'inicio'",
    'punctuation.section.embedded %}',
    'string.quoted "',
    'entity.other.attribute-name class',
    'string.unquoted x',
    'punctuation.definition.tag >',
    'punctuation.section.embedded {{',
    'variable.other.readwrite user',
    'variable.other.property name',
    'entity.name.function title',
    'punctuation.section.embedded }}',
    'constant.character.entity &amp;',
    'punctuation.definition.tag </',
    'entity.name.tag a',
    'punctuation.definition.tag >'
  ])
  assert.deepEqual(out[2], ['comment.block <!-- uno'])
  assert.deepEqual(out[3], ['comment.block dos -->'])
  assert.deepEqual(out[5], ['comment.block <b>no</b>'])
  assert.deepEqual(out[6][0], 'comment.block {% endcomment %}')
})

test('html: script and style blocks are coloured as javascript and css', () => {
  const out = pieces('html', '<script>\nconst a = "{{ x }}" // c\n</script><style>\np { color: red }\n</style>')
  assert.deepEqual(out[1], [
    'storage.type const',
    'variable.other.readwrite a',
    'string.quoted "',
    'punctuation.section.embedded {{',
    'variable.other.readwrite x',
    'punctuation.section.embedded }}',
    'string.quoted "',
    'comment.line // c'
  ])
  assert.deepEqual(out[2].slice(0, 2), ['punctuation.definition.tag </', 'entity.name.tag script'])
  assert.deepEqual(out[3], ['entity.name.tag p', 'support.type.property-name color', 'support.constant.property-value red'])
})

test('plain text and unknown files have no colours', () => {
  assert.deepEqual(pieces('plain', 'if x = "a" # b'), [[]])
})

test('languageOf maps file names to languages', () => {
  assert.equal(languageOf('a/views.py'), 'python')
  assert.equal(languageOf('templates/base.HTML'), 'html')
  assert.equal(languageOf('x.tsx'), 'tsx')
  assert.equal(languageOf('x.ts'), 'ts')
  assert.equal(languageOf('x.jsx'), 'jsx')
  assert.equal(languageOf('x.mjs'), 'js')
  assert.equal(languageOf('a.scss'), 'scss')
  assert.equal(languageOf('a.css'), 'css')
  assert.equal(languageOf('package.json'), 'json')
  assert.equal(languageOf('README.md'), 'plain')
  assert.equal(languageOf('Dockerfile'), 'plain')
})

test('a long file is tokenized quickly', () => {
  const lines = Array.from({ length: 20_000 }, (_, i) => `    value_${i} = compute(self, "texto", ${i}) + other.attr  # comentario`)
  const t0 = Date.now()
  highlightLines('python', lines)
  assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`)
})
