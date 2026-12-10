// `open`: a coincidencia opened in an Orca tab at its line and column, through
// `orca file open` (no host method takes a line). The path is relative to the
// workspace root; anything that leaves the root is refused.
import { orcaCli } from './orca-cli.ts'
import type { HandlerContext } from './handlers.ts'
import { insideRoot, realRoot } from './root-paths.ts'
import type { OpenInput, OpenResult } from './shared/protocol.ts'

/** A 1-based line or column as a CLI argument; anything that is not a positive integer is 1. */
function oneBasedArg(n: unknown): string {
  return String(Number.isInteger(n) && (n as number) > 0 ? n : 1)
}

export async function openHandler(input: OpenInput, ctx: HandlerContext): Promise<OpenResult> {
  const root = realRoot((await ctx.workspace()).path)
  if (typeof input.path !== 'string' || !insideRoot(root, input.path)) {
    return { ok: false, error: 'La ruta está fuera del workspace' }
  }
  const args = ['file', 'open', input.path, '--line', oneBasedArg(input.line), '--column', oneBasedArg(input.column), '--worktree', `path:${root}`, '--focus']
  const res = await orcaCli()('orca', args, { signal: ctx.signal })
  if (res.code !== 0) {
    const first = (res.stderr || res.stdout).trim().split(/\r?\n/)[0] || `código ${res.code}`
    return { ok: false, error: `No se pudo abrir el archivo: ${first}` }
  }
  return { ok: true }
}
