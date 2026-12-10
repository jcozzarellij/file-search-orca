// Custom editor for .orcasearch files: the search tab. This is its shell: it
// reads the search document (written by Ctrl+Shift+F in src/open-search.ts),
// applies Orca's editor font to the code, and wires the zones together:
// - header.ts: the consulta field and its Modos (Aa / ab / .*);
// - type-picker.ts: the selector de tipos at the end of the field;
// - status.ts: the status line (total, «Filtrado por», «Buscando…», Expandir/Contraer todo);
// - results-tree.ts: the coincidencias grouped by file (model in src/shared/results-tree.ts);
// - preview.ts and targets.ts: the Vista previa and its Ctrl+click Destinos;
// - src/shared/live-search.ts: search while typing, cancelling the previous one.
// Built from DOM nodes, never innerHTML with file or search content.
import type { FileTypesResult, OpenResult, PingResult, SearchResult } from '../src/shared/protocol.ts'
import { createLiveSearch, type LiveInput, type LiveState } from '../src/shared/live-search.ts'
import { createResultsTree, type Caret, type KeyOrigin } from '../src/shared/results-tree.ts'
import { queryOnOpen, readSearchDocument } from '../src/shared/search-document.ts'
import { loadLastQuery } from '../src/shared/search-prefs.ts'
import { filteredOutNotice, statusLine } from '../src/shared/status-line.ts'
import { menuCounts, shownResult, type WorkspaceTypes } from '../src/shared/type-filter.ts'
import { lineHeightPx, type Typography } from '../src/shared/typography.ts'
import { failureText, request } from './bridge.ts'
import { modesAndHistory, queryField } from './header.ts'
import { paintStaticIcons } from './icons.ts'
import { previewZone } from './preview.ts'
import { treeView, type TreeView } from './results-tree.ts'
import { statusView } from './status.ts'
import { ctrlClickTargets } from './targets.ts'
import './tooltip.ts'
import { typePicker, type TypePicker } from './type-picker.ts'

/** Wait after the last keystroke before searching: rg answers a truncated search in ~30 ms, so a short wait is enough to skip the keys of a word typed fast. */
const SEARCH_DELAY_MS = 80

const queryInput = document.getElementById('query') as HTMLInputElement
const listEl = document.getElementById('list') as HTMLDivElement

/** Uses the font of Orca's file editor for the code (rows and Vista previa). */
function applyTypography(t: Typography): void {
  const root = document.documentElement.style
  root.setProperty('--font-family', t.cssFontFamily)
  root.setProperty('--font-size', `${t.fontSize}px`)
  root.setProperty('--line-height', `${lineHeightPx(t)}px`)
  root.setProperty('--font-weight', t.fontWeight)
  root.setProperty('--ligatures', t.fontLigatures ? 'normal' : 'none')
}

const preview = previewZone(document.getElementById('preview') as HTMLElement, (pos) => openAt(pos.path, pos.line, pos.column))

// The results tree: selection, keyboard and opening. Esc closes nothing: no
// Orca API closes an editor tab (Ctrl+W and the tab's × do), see docs/orca-plugin/api.md.
// Created before `live`: createLiveSearch reports its first state at once, and onState uses it.
let view: TreeView | null = null
const tree = createResultsTree({
  onRows: (rows) => view?.draw(rows),
  onSelect: (index, _row, match) => {
    view?.select(index)
    preview.show(match)
  },
  onOpen: (m) => openAt(m.path, m.line, m.column)
})
view = treeView(listEl, tree)
const status = statusView(document.getElementById('status') as HTMLElement, { expandAll: tree.expandAll, collapseAll: tree.collapseAll })

/** The tipos de archivo of this tab's workspace (fileTypes), null until they answer. */
let workspaceTypes: WorkspaceTypes | null = null
let lastState: { state: LiveState; input: LiveInput } | null = null
/** The base search whose coincidencias the list shows. */
let drawnBase: SearchResult | null = null
/** Set right after `live` (it needs it); the first states arrive before. */
let picker: TypePicker | null = null

const live = createLiveSearch({
  delayMs: SEARCH_DELAY_MS,
  run: (input, signal) =>
    request<SearchResult>('search', input, { signal, timeoutMs: 60_000 }).catch((err) => {
      throw new Error(failureText(err))
    }),
  onState: (state, input) => {
    lastState = { state, input }
    status.show(statusLine(state, input, workspaceTypes, tree.rows().length > 0))
    // While a search runs the menu keeps the last counts.
    if (state.kind !== 'searching') picker?.setCounts(state.kind === 'done' ? menuCounts(state.base, state.exact, input.selection) : null)
    // While the base search runs the old rows stay; new rows (or none) select the first coincidencia.
    if (state.kind === 'searching') return
    const shown = state.kind === 'done' ? shownResult(state.base, state.exact, input.selection) : null
    // The same base again (a type checked, the exact search answering): a refilter keeps collapsed files and the selection.
    const base = state.kind === 'done' ? state.base : null
    const refilter = base !== null && base === drawnBase
    drawnBase = base
    if (!refilter) view?.fresh()
    tree.setMatches(shown?.ok ? shown.matches : [], { keep: refilter })
    const notice = filteredOutNotice(state, input)
    if (notice) listEl.append(filteredOutState(notice))
  }
})
/** The empty list when the selector de tipos hides every coincidencia: why, and «Quitar filtro». */
function filteredOutState(text: string): HTMLElement {
  const box = document.createElement('div')
  box.className = 'empty-state'
  const p = document.createElement('p')
  p.textContent = text
  const clear = document.createElement('button')
  clear.type = 'button'
  clear.className = 'btn'
  clear.textContent = 'Quitar filtro'
  clear.addEventListener('click', () => {
    picker?.clearFilter()
    queryInput.focus()
  })
  box.append(p, clear)
  return box
}

const field = queryField(queryInput, live, orca.storage)
// Modes and history come from orca.storage (not from the search document).
void modesAndHistory(document.getElementById('modes') as HTMLElement, queryInput, field, live, orca.storage)
picker = typePicker({
  button: document.getElementById('picker') as HTMLButtonElement,
  anchor: document.getElementById('sbox') as HTMLElement,
  field: queryInput,
  live,
  storage: orca.storage
})

/** Asks the workspace's tipos de archivo again (each new search document); a late answer of an older ask is dropped. */
let typesAsk = 0
function loadWorkspaceTypes(): void {
  const mine = ++typesAsk
  request<FileTypesResult>('fileTypes', {}, { timeoutMs: 30_000 }).then(
    (res) => {
      if (mine !== typesAsk || !res.ok) return
      workspaceTypes = { types: res.types, truncated: res.truncated }
      picker?.setWorkspace(workspaceTypes)
      if (lastState) status.show(statusLine(lastState.state, lastState.input, workspaceTypes, tree.rows().length > 0))
    },
    () => undefined
  )
}

paintStaticIcons()

if (orca.host.has('editor.readTypography')) {
  orca.host.call('editor.readTypography').then(applyTypography, () => undefined)
  orca.on('editor.typography.changed', applyTypography)
}

// Each Ctrl+Shift+F writes a new document (new `openedAt`), also into an open
// tab: take the focus again with the field's text selected. A selected text in
// the document replaces the consulta; the first document of the tab (opened
// again after Esc) starts with the last consulta.
let lastOpenedAt = -1
const lastQuery = loadLastQuery(orca.storage).catch(() => '')
orca.document?.onDidChange(async (doc) => {
  if (doc.content.kind !== 'text') return
  const search = readSearchDocument(doc.content.text)
  if (!search || search.openedAt === lastOpenedAt) return
  const firstOpen = lastOpenedAt === -1
  lastOpenedAt = search.openedAt
  loadWorkspaceTypes()
  picker?.reload()
  const query = queryOnOpen(search, { firstOpen, lastQuery: firstOpen ? await lastQuery : '' })
  if (query !== null) field.setQuery(query)
  field.focus()
})

function openAt(path: string, line: number, column: number): void {
  request<OpenResult>('open', { path, line, column }).then(
    (res) => {
      if (!res.ok) status.error(res.error)
    },
    (err) => status.error(failureText(err))
  )
}

// Ctrl+click on a path or symbol in the Vista previa opens its Destino.
ctrlClickTargets(preview, (t) => openAt(t.path, t.line, t.column))

/** Arrows and Enter act on the coincidencias only from the consulta field or the list (nothing focused counts). */
function keyOrigin(target: EventTarget | null): KeyOrigin {
  if (target === queryInput) return 'field'
  if (target === document.body || target === document.documentElement || listEl.contains(target as Node)) return 'list'
  return 'other'
}
/** Where the field's text cursor is: → and ← reach the tree only from its end or its start. */
function caretOf(input: HTMLInputElement): Caret {
  const { selectionStart: start, selectionEnd: end, value } = input
  if (start === null || start !== end) return 'middle'
  if (!value.length) return 'both'
  return start === 0 ? 'start' : start === value.length ? 'end' : 'middle'
}
document.addEventListener('keydown', (e) => {
  const origin = keyOrigin(e.target)
  const caret = origin === 'field' ? caretOf(queryInput) : undefined
  if (tree.handleKey({ key: e.key, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey, origin, caret })) {
    e.preventDefault()
  }
})

// The workspace name in the empty field; a workspace that cannot be searched shows why.
request<PingResult>('ping').then(
  (res) => {
    if (res.ok) queryInput.placeholder = `Buscar en ${res.workspace.name}`
    else status.error(res.error)
  },
  (err) => status.error(failureText(err))
)
if (!orca.document) loadWorkspaceTypes()

field.focus()
