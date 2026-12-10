// Ctrl+Shift+F: replaces Orca's `sidebar.search.toggle` (its shortcut, palette
// entry and menu). Writes the search document of the focused workspace and opens
// it in the search tab with `orca file open … --focus`; opening the same path
// again focuses the tab already open. If this throws or takes over 2 s, Orca runs
// its own search, so failures throw; a workspace that cannot be searched
// (remote, none focused) answers with a notice instead.
import type { OrcaWorkerApi } from 'orca/worker'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { orcaCli } from './orca-cli.ts'
import { WorkspaceError, resolveWorkspace } from './workspace.ts'
import type { HandlerContext } from './handlers.ts'
import { ignoredSearchDocumentFolder, searchDocumentFolder } from './search-location.ts'
import type { CloseSearchResult } from './shared/protocol.ts'
import { initialSearchDocument, readSearchDocument } from './shared/search-document.ts'

export const OPEN_SEARCH_COMMAND = 'file-search.open'
export const SEARCH_DOCUMENT_NAME = 'Buscar.orcasearch'

/** Real absolute form of a folder, so short (8.3) names and links compare equal. */
function real(dir: string): string {
  try {
    return realpathSync.native(dir)
  } catch {
    return dir
  }
}

function summary(res: { code: number; stdout: string; stderr: string }): string {
  return (res.stderr || res.stdout).trim().split(/\r?\n/)[0] || `exit code ${res.code}`
}

/**
 * Writes the search document of the workspace (keeping the previous query and
 * modes) and returns its path relative to the workspace root.
 */
export function writeSearchDocument(root: string, query?: string): string {
  const rel = `${ignoredSearchDocumentFolder(root)}/${SEARCH_DOCUMENT_NAME}`
  const file = join(root, ...rel.split('/'))
  const previous = existsSync(file) ? readSearchDocument(readFileSync(file, 'utf8')) : null
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(initialSearchDocument(previous, query, Date.now()), null, 1))
  return rel
}

/**
 * Esc in the search tab. No host method or CLI command closes an editor tab,
 * so the worker removes the search document and Orca drops the tab of a file
 * deleted on disk (to verify live; Ctrl+W and the tab's × always work).
 */
export async function closeSearchHandler(_input: unknown, ctx: HandlerContext): Promise<CloseSearchResult> {
  const root = real((await ctx.workspace()).path)
  const file = join(root, ...searchDocumentFolder(root).split('/'), SEARCH_DOCUMENT_NAME)
  rmSync(file, { force: true })
  return { ok: true }
}

export function registerOpenSearch(orca: OrcaWorkerApi): void {
  orca.commands.register(OPEN_SEARCH_COMMAND, async (args, { signal }) => {
    try {
      return await openSearch(args, signal)
    } catch (err) {
      // Orca swallows the failure and runs its native search: leave a trace.
      orca.log(`Ctrl+Shift+F failed: ${(err as Error)?.message ?? err}`)
      throw err
    }
  })

  async function openSearch(args: unknown, signal: AbortSignal): Promise<string> {
    let root: string
    try {
      root = real((await resolveWorkspace(orca, null, signal)).path)
    } catch (err) {
      if (err instanceof WorkspaceError) return err.message
      throw err
    }
    const query = (args as { query?: unknown } | null)?.query
    const rel = writeSearchDocument(root, typeof query === 'string' ? query : undefined)
    const res = await orcaCli()('orca', ['file', 'open', rel, '--worktree', `path:${root}`, '--focus', '--json'], { signal })
    if (res.code !== 0) throw new Error(`orca file open failed: ${summary(res)}`)
    return 'Pestaña de búsqueda abierta'
  }
}
