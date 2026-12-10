// `resolveTarget`: the Destinos of a token under Ctrl+click in the Vista
// previa. One resolver per token kind; `path` lives here, `symbol` in
// symbols.ts. Workspace files are listed with `rg --files` (listFiles in
// ripgrep.ts: hidden files too, respecting .gitignore, without `.git` nor the
// search document's folder).
import type { HandlerContext } from './handlers.ts'
import { listFiles } from './ripgrep.ts'
import { resolveSymbol } from './symbols.ts'
import { TARGETS_LIMIT } from './shared/protocol.ts'
import type { ResolveTargetInput, ResolveTargetResult, Target } from './shared/protocol.ts'

/** What a resolver gets: the workspace root, the token text and the file it was clicked in. */
export type ResolveRequest = { root: string; text: string; from: string | null; signal: AbortSignal }

type Resolver = (req: ResolveRequest) => Promise<ResolveTargetResult>

/** `./a\b.html`, `/a/b.html` -> `a/b.html`; null for an empty path or one that climbs (`..`). */
function normalPath(text: string): string | null {
  const s = text.trim().replace(/\\/g, '/').replace(/^(\.?\/)+/, '')
  if (!s || s.split('/').includes('..')) return null
  return s
}

function atStart(path: string): Target {
  return { path, line: 1, column: 1 }
}

/**
 * A path: the exact file from the root; else every `<...>/templates/<path>`;
 * else every `<...>/static/<path>`. The first step that finds something wins.
 */
async function resolvePath(req: ResolveRequest): Promise<ResolveTargetResult> {
  const path = normalPath(req.text)
  if (!path) return { ok: true, targets: [] }
  const listed = await listFiles(req.root, req.signal)
  if (!listed.ok) return listed
  const files = listed.files.sort()
  const under = (folder: string) => (f: string) => f === `${folder}/${path}` || f.endsWith(`/${folder}/${path}`)
  for (const found of [files.filter((f) => f === path), files.filter(under('templates')), files.filter(under('static'))]) {
    if (found.length) return { ok: true, targets: found.slice(0, TARGETS_LIMIT).map(atStart) }
  }
  return { ok: true, targets: [] }
}

const RESOLVERS: Record<string, Resolver> = {
  path: resolvePath,
  symbol: resolveSymbol
}

export async function resolveTargetHandler(input: ResolveTargetInput, ctx: HandlerContext): Promise<ResolveTargetResult> {
  const resolver = RESOLVERS[input.kind]
  if (!resolver) return { ok: false, error: `Tipo de Destino desconocido: ${String(input.kind)}` }
  if (typeof input.text !== 'string' || !input.text.trim()) return { ok: true, targets: [] }
  const root = (await ctx.workspace()).path
  const from = typeof input.from === 'string' && input.from ? input.from : null
  return resolver({ root, text: input.text, from, signal: ctx.signal })
}
