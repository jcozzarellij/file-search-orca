// The status line of the search tab, under the field: the total of what the
// list shows, «Filtrado por: …» while the selector de tipos filters, the
// «Buscando…» spinner and whether there are rows to expand or collapse.
// Pure: no DOM; the frame draws it on every live-search state.
import { headerText } from './results.ts'
import type { LiveInput, LiveState } from './live-search.ts'
import { filterLabel, shownResult, type WorkspaceTypes } from './type-filter.ts'

export type StatusLine = {
  /** The total («20 coincidencias en 6 archivos»), «Sin coincidencias», the error, or ''. */
  text: string
  /** `text` is an error (drawn in the destructive colour). */
  error: boolean
  /** A search runs: the spinner with «Buscando…». */
  busy: boolean
  /** «Filtrado por: Python, HTML», '' without an active filter. */
  filter: string
  /** The list has rows: Expandir todo and Contraer todo can act. */
  hasRows: boolean
}

/** `rowsOnScreen`: the list still shows rows (of the previous search while the new one runs). */
export function statusLine(state: LiveState, input: LiveInput, workspace: WorkspaceTypes | null, rowsOnScreen = false): StatusLine {
  const filter = filterLabel(input.selection, workspace)
  if (state.kind === 'idle') return { text: '', error: false, busy: false, filter, hasRows: false }
  if (state.kind === 'searching') return { text: '', error: false, busy: true, filter, hasRows: rowsOnScreen }
  const shown = shownResult(state.base, state.exact, input.selection)
  if (!shown.ok) return { text: shown.error, error: true, busy: false, filter: '', hasRows: false }
  const text = shown.total === 0 && !shown.pending ? 'Sin coincidencias' : headerText(shown)
  return { text, error: false, busy: shown.pending, filter, hasRows: shown.total > 0 }
}
