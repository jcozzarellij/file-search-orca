import type { OrcaWorkerApi } from 'orca/worker'
import { registerHandlers } from './handlers.ts'
import { closeSearchHandler, registerOpenSearch } from './open-search.ts'
import { searchHandler } from './search.ts'
import type { PingResult } from './shared/protocol.ts'

export default function activate(orca: OrcaWorkerApi): void {
  // Requests from the search tab (orca.plugin.request). Later tickets add theirs here.
  registerHandlers(orca, {
    // Smoke handler of the minimal plugin: resolves the focused workspace.
    ping: async (_input, ctx): Promise<PingResult> => ({ ok: true, workspace: await ctx.workspace() }),
    closeSearch: closeSearchHandler,
    // The consulta -> coincidencias, with ripgrep.
    search: searchHandler
  })
  // Ctrl+Shift+F (replaces sidebar.search.toggle).
  registerOpenSearch(orca)
  orca.log(`file-search worker activated (node ${process.version})`)
}
