// Ctrl+Shift+F: replaces Orca's `sidebar.search.toggle` (its shortcut, palette
// entry and menu). Writes the search document of the focused workspace and opens
// it in the search tab with `orca file open … --focus`; opening the same path
// again focuses the tab already open. If this throws or takes over 2 s, Orca runs
// its own search, so failures throw; a workspace that cannot be searched
// (remote, none focused) answers with a notice instead.
import type { OrcaWorkerApi } from 'orca/worker'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { orcaCli } from './orca-cli.ts'
import { WorkspaceError, resolveWorkspace } from './workspace.ts'
import { realRoot } from './root-paths.ts'
import { ignoredSearchDocumentFolder } from './search-location.ts'
import { initialSearchDocument, readSearchDocument } from './shared/search-document.ts'

export const OPEN_SEARCH_COMMAND = 'file-search.open'
/** The tab shows this name (Orca names a custom editor's tab after its file). */
export const SEARCH_DOCUMENT_NAME = 'Buscar en archivos.orcasearch'
/** The name of the search document before it was SEARCH_DOCUMENT_NAME: read once for its modes, then deleted. */
export const OLD_SEARCH_DOCUMENT_NAME = 'Buscar.orcasearch'


function summary(res: { code: number; stdout: string; stderr: string }): string {
  return (res.stderr || res.stdout).trim().split(/\r?\n/)[0] || `exit code ${res.code}`
}

function readDocument(file: string) {
  return existsSync(file) ? readSearchDocument(readFileSync(file, 'utf8')) : null
}

/**
 * Writes the search document of the workspace (keeping the previous modes;
 * the consulta only when text was selected) and returns its path relative
 * to the workspace root. An old OLD_SEARCH_DOCUMENT_NAME next to it is the
 * previous document when there is no newer one, and is deleted.
 */
export function writeSearchDocument(root: string, query?: string): string {
  const folder = ignoredSearchDocumentFolder(root)
  const rel = `${folder}/${SEARCH_DOCUMENT_NAME}`
  const file = join(root, ...rel.split('/'))
  const oldFile = join(root, ...folder.split('/'), OLD_SEARCH_DOCUMENT_NAME)
  const previous = readDocument(file) ?? readDocument(oldFile)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(initialSearchDocument(previous, query, Date.now()), null, 1))
  rmSync(oldFile, { force: true })
  return rel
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
      root = realRoot((await resolveWorkspace(orca, null, signal)).path)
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
