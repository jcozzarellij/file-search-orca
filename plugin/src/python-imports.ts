// Reading Python source for the `symbol` resolver (symbols.ts): which imports
// bind a name, which workspace files a module maps to, and where a line defines
// a class or function. Pure: no file system and no ripgrep.

/** A module the clicked name may come from: `name` is defined in it (null = the name is the module). */
export type ImportOrigin = { module: string; name: string | null }

export const IDENTIFIER = /^[\p{L}_][\p{L}\p{N}_]*$/u

/** `X`, `X as Y` -> [X, Y] (Y = X without `as`). */
function binding(item: string): [string, string] | null {
  const m = /^([\p{L}\p{N}_.]+)(?:\s+as\s+([\p{L}\p{N}_]+))?$/u.exec(item.trim())
  return m ? [m[1], m[2] ?? m[1]] : null
}

/**
 * The imports of `source` that may bind `name`: `from a.b import X`,
 * `... import X as Y`, `from a import *`, `import a.b`, `import a.b as c` and
 * relative imports, also split over parentheses or backslashes.
 */
export function importOrigins(source: string, name: string): ImportOrigin[] {
  // Parenthesised and backslash-continued imports become one line; comments go.
  const code = source
    .replace(/#[^\n]*/g, '')
    .replace(/\\\r?\n/g, ' ')
    .replace(/\(([^)]*)\)/g, (_, inner: string) => inner.replace(/\r?\n/g, ' '))
  const origins: ImportOrigin[] = []
  for (const line of code.split(/\r?\n|;/)) {
    const from = /^\s*from\s+([.\p{L}\p{N}_]+)\s+import\s+(.+)$/u.exec(line)
    if (from) {
      for (const item of from[2].split(',')) {
        if (item.trim() === '*') origins.push({ module: from[1], name })
        const b = binding(item)
        if (b && b[1] === name) origins.push({ module: from[1], name: b[0] })
      }
      continue
    }
    const plain = /^\s*import\s+(.+)$/u.exec(line)
    if (plain) {
      for (const item of plain[1].split(',')) {
        const b = binding(item)
        if (!b) continue
        if (b[1] === name) origins.push({ module: b[0], name: null })
        else if (b[0] === b[1]) origins.push({ module: b[0], name })
      }
    }
  }
  return origins
}

/**
 * The files of a module (`a.b`, `.b`, `..`) imported from the file `from`,
 * among the workspace `.py` files: `a/b.py` or `a/b/__init__.py`, at the root
 * or under a source folder (`src/a/b.py`); relative ones next to `from`.
 */
export function moduleFiles(module: string, from: string | null, files: string[]): string[] {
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

/** The 1-based column of `name` when `line` defines it (`class`, `def`, `async def`), else 0. */
export function definitionColumn(line: string, name: string): number {
  const m = /^(\s*(?:async\s+def|def|class)\s+)([\p{L}\p{N}_]+)/u.exec(line)
  return m && m[2] === name ? m[1].length + 1 : 0
}
