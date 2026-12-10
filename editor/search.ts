// Custom editor for .orcasearch files: the search tab. This is its shell: it
// reads the search document (written by Ctrl+Shift+F in src/open-search.ts),
// applies Orca's editor font, closes on Esc, and wires the zones together:
// - header.ts: the consulta field (modes and máscara join it in #modes/#mask);
// - results-list.ts: the status line and the list of coincidencias;
// - preview.ts and targets.ts: the Vista previa and its Ctrl+click Destinos;
// - src/shared/live-search.ts: search while typing, cancelling the previous one.
// Built from DOM nodes, never innerHTML with file or search content.
import type { OpenResult, PingResult, SearchResult } from '../src/shared/protocol.ts'
import { createLiveSearch } from '../src/shared/live-search.ts'
import type { ListState } from '../src/shared/results.ts'
import { shownResult } from '../src/shared/type-filter.ts'
import { createSelection, type KeyOrigin } from '../src/shared/selection.ts'
import { queryOnOpen, readSearchDocument } from '../src/shared/search-document.ts'
import { loadLastQuery } from '../src/shared/search-prefs.ts'
import { lineHeightPx, type Typography } from '../src/shared/typography.ts'
import { failureText, request } from './bridge.ts'
import { modesAndHistory, queryField } from './header.ts'
import { paintStaticIcons } from './icons.ts'
import { maskZone } from './mask.ts'
import { previewZone } from './preview.ts'
import { resultsList } from './results-list.ts'
import { ctrlClickTargets } from './targets.ts'
import './tooltip.ts'

/** Wait after the last keystroke before searching. */
const SEARCH_DELAY_MS = 150

const queryInput = document.getElementById('query') as HTMLInputElement
const list = resultsList(document.getElementById('status') as HTMLDivElement, document.getElementById('list') as HTMLDivElement)

/** Uses the font of Orca's file editor for the rows and the preview. */
function applyTypography(t: Typography): void {
  const root = document.documentElement.style
  root.setProperty('--font-family', t.cssFontFamily)
  root.setProperty('--font-size', `${t.fontSize}px`)
  root.setProperty('--line-height', `${lineHeightPx(t)}px`)
  root.setProperty('--font-weight', t.fontWeight)
  root.setProperty('--ligatures', t.fontLigatures ? 'normal' : 'none')
}

const preview = previewZone(document.getElementById('preview') as HTMLDivElement, (pos) => openAt(pos.path, pos.line, pos.column))

// Selection and keyboard: arrows and Enter (open). Esc closes nothing: no Orca
// API closes an editor tab (Ctrl+W and the tab's × do), see docs/orca-plugin/api.md.
// Created before `live`: createLiveSearch reports its first state at once, and onState uses it.
const selection = createSelection({
  onChange: (index) => {
    list.select(index)
    preview.show(list.matches()[index] ?? null)
  },
  onOpen: (index) => {
    const m = list.matches()[index]
    if (m) openAt(m.path, m.line, m.column)
  }
})
const live = createLiveSearch({
  delayMs: SEARCH_DELAY_MS,
  run: (input, signal) =>
    request<SearchResult>('search', input, { signal, timeoutMs: 60_000 }).catch((err) => {
      throw new Error(failureText(err))
    }),
  onState: (live, input) => {
    // Until the new frame draws the tree: the flat list shows what type-filter.ts says to show.
    const state: ListState = live.kind === 'done' ? { kind: 'done', result: shownResult(live.base, live.exact, input.selection) } : live
    list.show(state)
    // New rows (or none) select the first one; while searching the old rows stay.
    if (state.kind !== 'searching') {
      selection.setCount(list.matches().length)
      // setCount only notifies when the selection changes: keep the preview in step with the new rows.
      preview.show(list.matches()[selection.current()] ?? null)
    }
  }
})
const field = queryField(queryInput, live, orca.storage)
// Modes and history come from orca.storage (not from the search document).
void modesAndHistory(document.getElementById('modes') as HTMLElement, queryInput, field, live, orca.storage)
maskZone(document.getElementById('mask') as HTMLDivElement, live)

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
  const query = queryOnOpen(search, { firstOpen, lastQuery: firstOpen ? await lastQuery : '' })
  if (query !== null) field.setQuery(query)
  field.focus()
})

function showFailure(err: unknown): void {
  list.show({ kind: 'done', result: { ok: false, error: failureText(err) } })
}

function openAt(path: string, line: number, column: number): void {
  request<OpenResult>('open', { path, line, column }).then((res) => {
    if (!res.ok) list.show({ kind: 'done', result: res })
  }, showFailure)
}

// Ctrl+click on a path or symbol in the Vista previa opens its Destino.
ctrlClickTargets(preview, (t) => openAt(t.path, t.line, t.column))

/** Arrows and Enter act on the coincidencias only from the consulta field or the list (nothing focused counts). */
function keyOrigin(target: EventTarget | null): KeyOrigin {
  if (target === queryInput) return 'field'
  if (target === document.body || target === document.documentElement || list.element.contains(target as Node)) return 'list'
  return 'other'
}
document.addEventListener('keydown', (e) => {
  if (selection.handleKey({ key: e.key, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey, origin: keyOrigin(e.target) })) {
    e.preventDefault()
  }
})
list.element.addEventListener('click', (e) => selection.click(list.indexAt(e.target)))
list.element.addEventListener('dblclick', (e) => selection.doubleClick(list.indexAt(e.target)))

// The workspace name in the empty field; a workspace that cannot be searched shows why.
request<PingResult>('ping').then(
  (res) => {
    if (res.ok) queryInput.placeholder = `Buscar en ${res.workspace.name}`
    else list.show({ kind: 'done', result: res })
  },
  (err) => list.show({ kind: 'done', result: { ok: false, error: failureText(err) } })
)

field.focus()
