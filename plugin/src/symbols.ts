// The `symbol` resolver of resolveTarget: where a Python name is defined, as
// PyCharm does it. First the imports of the clicked file (`from a.b import X`,
// `... import X as Y`, `import a.b`, relative imports) point at a module, mapped
// to `a/b.py` or `a/b/__init__.py`, searched for `class X` / `def X`. When
// they find nothing, the same definition is searched in every `*.py` (ripgrep).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runRipgrep } from './ripgrep.ts'
import { GIT_DOCUMENT_FOLDER, HIDDEN_DOCUMENT_FOLDER } from './search-location.ts'
import { TARGETS_LIMIT } from './shared/protocol.ts'
import type { ResolveTargetResult, Target } from './shared/protocol.ts'
import { listFiles, type ResolveRequest } from './targets.ts'

/** A module the clicked name may come from: `name` is defined in it (null = the name is the module). */
type Origin = { module: string; name: string | null }

const IDENTIFIER = /^[\p{L}_][\p{L}\p{N}_]*$/u

/** `X`, `X as Y` -> [X, Y] (Y = X without `as`). */
function binding(item: string): [string, string] | null {
  const m = /^([\p{L}\p{N}_.]+)(?:\s+as\s+([\p{L}\p{N}_]+))?$/u.exec(item.trim())
  return m ? [m[1], m[2] ?? m[1]] : null
}

/** The imports of `source` that bind `text`. */
function originsOf(source: string, text: string): Origin[] {
  // Parenthesised and backslash-continued imports become one line; comments go.
  const code = source
    .replace(/#[^\n]*/g, '')
    .replace(/\\\r?\n/g, ' ')
    .replace(/\(([^)]*)\)/g, (_, inner: string) => inner.replace(/\r?\n/g, ' '))
  const origins: Origin[] = []
  for (const line of code.split(/\r?\n|;/)) {
    const from = /^\s*from\s+([.\p{L}\p{N}_]+)\s+import\s+(.+)$/u.exec(line)
    if (from) {
      for (const item of from[2].split(',')) {
        if (item.trim() === '*') origins.push({ module: from[1], name: text })
        const b = binding(item)
        if (b && b[1] === text) origins.push({ module: from[1], name: b[0] })
      }
      continue
    }
    const plain = /^\s*import\s+(.+)$/u.exec(line)
    if (plain) {
      for (const item of plain[1].split(',')) {
        const b = binding(item)
        if (!b) continue
        if (b[1] === text) origins.push({ module: b[0], name: null })
        else if (b[0] === b[1]) origins.push({ module: b[0], name: text })
      }
    }
  }
  return origins
}

/** The candidate files of a module (`a.b`, `.b`, `..`) imported from `from`, among the workspace `.py` files. */
function moduleFiles(module: string, from: string | null, files: string[]): string[] {
  const dots = /^\.*/.exec(module)![0].length
  const rest = module.slice(dots).split('.').filter(Boolean)
  const paths = (base: string[]) => {
    const p = [...base, ...rest].join('/')
    return p ? [`${p}.py`, `${p}/__init__.py`] : ['__init__.py']
  }
  if (dots) {
    if (!from) return []
    const base = from.split('/').slice(0, -1)
    for (let i = 1; i < dots; i++) {
      if (!base.length) return []
      base.pop()
    }
    const wanted = paths(base)
    return files.filter((f) => wanted.includes(f))
  }
  if (!rest.length) return []
  const wanted = paths([])
  const exact = files.filter((f) => wanted.includes(f))
  if (exact.length) return exact
  // A source root below the workspace root (`src/a/b.py`).
  return files.filter((f) => wanted.some((w) => f.endsWith(`/${w}`)))
}

/** `^\s*(class|def) name\b` on one line -> the 1-based column of the name, or 0. */
function definitionColumn(line: string, name: string): number {
  const m = /^(\s*(?:async\s+def|def|class)\s+)([\p{L}\p{N}_]+)/u.exec(line)
  return m && m[2] === name ? m[1].length + 1 : 0
}

async function definitionsIn(root: string, path: string, name: string): Promise<Target[]> {
  let text: string
  try {
    text = await readFile(join(root, path), 'utf8')
  } catch {
    return []
  }
  const targets: Target[] = []
  text.split(/\r?\n/).forEach((line, i) => {
    const column = definitionColumn(line, name)
    if (column) targets.push({ path, line: i + 1, column })
  })
  return targets
}

async function fromImports(req: ResolveRequest, files: string[]): Promise<Target[]> {
  if (!req.from) return []
  let source: string
  try {
    source = await readFile(join(req.root, req.from), 'utf8')
  } catch {
    return []
  }
  const targets: Target[] = []
  for (const origin of originsOf(source, req.text)) {
    const atStart = (module: string) => moduleFiles(module, req.from, files).map((path) => ({ path, line: 1, column: 1 }))
    if (origin.name === null) {
      targets.push(...atStart(origin.module))
      continue
    }
    const defined: Target[] = []
    for (const file of moduleFiles(origin.module, req.from, files)) defined.push(...(await definitionsIn(req.root, file, origin.name)))
    // `from pkg import mod`: the name is a submodule.
    const sep = origin.module.endsWith('.') ? '' : '.'
    targets.push(...(defined.length ? defined : atStart(`${origin.module}${sep}${origin.name}`)))
  }
  return targets
}

function unique(targets: Target[]): Target[] {
  const seen = new Set<string>()
  return targets.filter((t) => {
    const key = `${t.path}:${t.line}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** `^\s*(class|def) name\b` in every `*.py` of the workspace, in path and line order. */
async function everywhere(root: string, name: string, signal: AbortSignal): Promise<ResolveTargetResult> {
  const args = ['--no-config', '--no-messages', '--line-number', '--with-filename', '--null', '--no-heading', '--color', 'never']
  args.push('--glob', '*.py', '--glob', `!/${HIDDEN_DOCUMENT_FOLDER}/`, '--glob', `!/${GIT_DOCUMENT_FOLDER}/`)
  args.push('--regexp', `^\\s*(async\\s+def|def|class)\\s+${name}\\b`, '--', '.')
  const res = await runRipgrep({ args, cwd: root, signal })
  // 1 = no definition; 2 with output = some file could not be read.
  if (res.code !== 0 && res.code !== 1 && !(res.code === 2 && res.stdout)) {
    const first = res.stderr.trim().split(/\r?\n/)[0] || `código ${res.code}`
    return { ok: false, error: first.startsWith('No se encontró') ? first : `ripgrep: ${first}` }
  }
  const targets: Target[] = []
  for (const row of res.stdout.split(/\r?\n/)) {
    const m = /^(.*?)\0(\d+):(.*)$/s.exec(row)
    if (!m) continue
    const column = definitionColumn(m[3], name)
    if (column) targets.push({ path: m[1].replace(/\\/g, '/').replace(/^\.\//, ''), line: Number(m[2]), column })
  }
  targets.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line))
  return { ok: true, targets: targets.slice(0, TARGETS_LIMIT) }
}

export async function resolveSymbol(req: ResolveRequest): Promise<ResolveTargetResult> {
  const text = req.text.trim()
  if (!IDENTIFIER.test(text)) return { ok: true, targets: [] }
  const listed = await listFiles(req.root, req.signal, ['*.py'])
  if (!listed.ok) return listed
  const files = listed.files.sort()
  const imported = unique(await fromImports({ ...req, text }, files))
  if (imported.length) return { ok: true, targets: imported.slice(0, TARGETS_LIMIT) }
  return everywhere(req.root, text, req.signal)
}
