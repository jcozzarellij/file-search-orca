// `open`: a coincidencia opened in an Orca tab at its line and column, through
// `orca file open` (no host method takes a line). The path is relative to the
// workspace root; anything that leaves the root is refused.
import { realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { orcaCli } from './orca-cli.ts'
import type { HandlerContext } from './handlers.ts'
import type { OpenInput, OpenResult } from './shared/protocol.ts'

function real(dir: string): string {
  try {
    return realpathSync.native(dir)
  } catch {
    return dir
  }
}

function insideRoot(root: string, path: string): boolean {
  if (!path || isAbsolute(path) || /^[a-zA-Z]:/.test(path)) return false
  const rel = relative(root, resolve(root, path))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

function positive(n: unknown): string {
  return String(Number.isInteger(n) && (n as number) > 0 ? n : 1)
}

export async function openHandler(input: OpenInput, ctx: HandlerContext): Promise<OpenResult> {
  const root = real((await ctx.workspace()).path)
  if (typeof input.path !== 'string' || !insideRoot(root, input.path)) {
    return { ok: false, error: 'La ruta está fuera del workspace' }
  }
  const args = ['file', 'open', input.path, '--line', positive(input.line), '--column', positive(input.column), '--worktree', `path:${root}`, '--focus']
  const res = await orcaCli()('orca', args, { signal: ctx.signal })
  if (res.code !== 0) {
    const first = (res.stderr || res.stdout).trim().split(/\r?\n/)[0] || `código ${res.code}`
    return { ok: false, error: `No se pudo abrir el archivo: ${first}` }
  }
  return { ok: true }
}
