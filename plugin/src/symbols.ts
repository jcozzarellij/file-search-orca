// The `symbol` resolver of resolveTarget: where a Python name is defined, as
// PyCharm does it. First the imports of the clicked file point at a module
// (python-imports.ts reads them), searched for `class X` / `def X`. When they
// find nothing, the same definition is searched in every `*.py` (ripgrep).
// Only from a `.py` file: elsewhere a name is no Destino.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { IDENTIFIER, definitionColumn, importOrigins, moduleFiles } from './python-imports.ts'
import { WORKSPACE_FILTERS, byPathAndLine, listFiles, ripgrepAnswered, ripgrepFailure, ripgrepPath, runRipgrep } from './ripgrep.ts'
import { TARGETS_LIMIT } from './shared/protocol.ts'
import type { ResolveTargetResult, Target } from './shared/protocol.ts'
import { symbolsIn } from './shared/tokens.ts'

/** What the resolver gets: the workspace root, the name and the file it was clicked in. */
export type SymbolRequest = { root: string; text: string; from: string | null; signal: AbortSignal }

async function readText(root: string, path: string): Promise<string | null> {
  try {
    return await readFile(join(root, path), 'utf8')
  } catch {
    return null
  }
}

async function definitionsIn(root: string, path: string, name: string): Promise<Target[]> {
  const text = await readText(root, path)
  if (text === null) return []
  const targets: Target[] = []
  text.split(/\r?\n/).forEach((line, i) => {
    const column = definitionColumn(line, name)
    if (column) targets.push({ path, line: i + 1, column })
  })
  return targets
}

async function fromImports(req: SymbolRequest, files: string[]): Promise<Target[]> {
  if (!req.from) return []
  const source = await readText(req.root, req.from)
  if (source === null) return []
  const atStart = (module: string) => moduleFiles(module, req.from, files).map((path) => ({ path, line: 1, column: 1 }))
  const targets: Target[] = []
  for (const origin of importOrigins(source, req.text)) {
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
  args.push('--glob', '*.py', ...WORKSPACE_FILTERS)
  args.push('--regexp', `^\\s*(async\\s+def|def|class)\\s+${name}\\b`, '--', '.')
  const res = await runRipgrep({ args, cwd: root, signal })
  if (!ripgrepAnswered(res)) return { ok: false, error: ripgrepFailure(res) }
  const targets: Target[] = []
  for (const row of res.stdout.split(/\r?\n/)) {
    const m = /^(.*?)\0(\d+):(.*)$/s.exec(row)
    if (!m) continue
    const column = definitionColumn(m[3], name)
    if (column) targets.push({ path: ripgrepPath(m[1]), line: Number(m[2]), column })
  }
  targets.sort(byPathAndLine)
  return { ok: true, targets: targets.slice(0, TARGETS_LIMIT) }
}

export async function resolveSymbol(req: SymbolRequest): Promise<ResolveTargetResult> {
  const text = req.text.trim()
  if (!IDENTIFIER.test(text)) return { ok: true, targets: [] }
  if (req.from !== null && !symbolsIn(req.from)) return { ok: true, targets: [] }
  const listed = await listFiles(req.root, req.signal, ['*.py'])
  if (!listed.ok) return listed
  const files = listed.files.sort()
  const imported = unique(await fromImports({ ...req, text }, files))
  if (imported.length) return { ok: true, targets: imported.slice(0, TARGETS_LIMIT) }
  return everywhere(req.root, text, req.signal)
}
