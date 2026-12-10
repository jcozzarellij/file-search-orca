// Custom editor for .orcasearch files: the search tab. This is its shell: it
// reads the search document (written by Ctrl+Shift+F in src/open-search.ts),
// applies Orca's editor font, closes on Esc, and wires the zones together:
// - header.ts: the consulta field (modes and máscara join it in #modes/#mask);
// - results-list.ts: the status line and the list of coincidencias;
// - preview.ts and targets.ts: the Vista previa and its Ctrl+click Destinos;
// - src/shared/live-search.ts: search while typing, cancelling the previous one.
// Built from DOM nodes, never innerHTML with file or search content.
import type { CloseSearchResult, OpenResult, PingResult, SearchResult } from '../src/shared/protocol.ts'
import { createLiveSearch } from '../src/shared/live-search.ts'
import { createSelection } from '../src/shared/selection.ts'
import { readSearchDocument } from '../src/shared/search-document.ts'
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

const live = createLiveSearch({
  delayMs: SEARCH_DELAY_MS,
  run: (input, signal) =>
    request<SearchResult>('search', input, { signal, timeoutMs: 60_000 }).catch((err) => {
      throw new Error(failureText(err))
    }),
  onState: (state) => {
    list.show(state)
    // New rows (or none) select the first one; while searching the old rows stay.
    if (state.kind !== 'searching') {
      selection.setCount(list.matches().length)
      // setCount only notifies when the selection changes: keep the preview in step with the new rows.
      preview.show(list.matches()[selection.current()] ?? null)
    }
  }
})
const field = queryField(queryInput, live)
// Modes and history come from orca.storage (not from the search document).
void modesAndHistory(document.getElementById('modes') as HTMLElement, queryInput, live, orca.storage)
const mask = maskZone(document.getElementById('mask') as HTMLDivElement, live)

paintStaticIcons()

if (orca.host.has('editor.readTypography')) {
  orca.host.call('editor.readTypography').then(applyTypography, () => undefined)
  orca.on('editor.typography.changed', applyTypography)
}

// Each Ctrl+Shift+F writes a new document (new `openedAt`), also into an open
// tab: take its consulta, search it and take the focus again.
let lastOpenedAt = -1
orca.document?.onDidChange((doc) => {
  if (doc.content.kind !== 'text') return
  const search = readSearchDocument(doc.content.text)
  if (!search || search.openedAt === lastOpenedAt) return
  lastOpenedAt = search.openedAt
  mask.setMask(search.mask)
  field.setQuery(search.query)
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

// Selection and keyboard: arrows, Enter (open) and Esc (close the tab).
const selection = createSelection({
  onChange: (index) => {
    list.select(index)
    preview.show(list.matches()[index] ?? null)
  },
  onOpen: (index) => {
    const m = list.matches()[index]
    if (m) openAt(m.path, m.line, m.column)
  },
  onClose: () => {
    live.dispose()
    request<CloseSearchResult>('closeSearch').then((res) => {
      if (!res.ok) list.show({ kind: 'done', result: res })
    }, showFailure)
  }
})
document.addEventListener('keydown', (e) => {
  if (selection.handleKey(e)) e.preventDefault()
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
