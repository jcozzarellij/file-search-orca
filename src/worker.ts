import type { OrcaWorkerApi } from 'orca/worker'
import { fileTypesHandler } from './file-types-handler.ts'
import { registerHandlers } from './handlers.ts'
import { registerOpenSearch } from './open-search.ts'
import { openHandler } from './open.ts'
import { previewHandler } from './preview.ts'
import { searchHandler } from './search.ts'
import { resolveTargetHandler } from './targets.ts'
import { themeColorsHandler } from './theme-colors.ts'
import type { PingResult } from './shared/protocol.ts'

export default function activate(orca: OrcaWorkerApi): void {
  // Requests from the search tab (orca.plugin.request). Later tickets add theirs here.
  registerHandlers(orca, {
    // Smoke handler of the minimal plugin: resolves the focused workspace.
    ping: async (_input, ctx): Promise<PingResult> => ({ ok: true, workspace: await ctx.workspace() }),
    // The consulta -> coincidencias, with ripgrep.
    search: searchHandler,
    // A coincidencia opened in an Orca tab at its line and column.
    open: openHandler,
    // The lines of a file around a coincidencia (Vista previa).
    preview: previewHandler,
    // The Destinos of a path or symbol under Ctrl+click in the Vista previa.
    resolveTarget: resolveTargetHandler,
    // The workspace files counted by tipo de archivo (selector de tipos).
    fileTypes: fileTypesHandler,
    // The syntax colours of Orca's theme for the Vista previa.
    themeColors: themeColorsHandler
  })
  // Ctrl+Shift+F (replaces sidebar.search.toggle).
  registerOpenSearch(orca)
  orca.log(`file-search worker activated (node ${process.version})`)
}
