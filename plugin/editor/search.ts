// Custom editor for .orcasearch files: the search tab. Ticket #3 draws the
// consulta field from the search document (written by Ctrl+Shift+F in
// src/open-search.ts), focused with its text selected, and closes on Esc.
// Matches arrive in a later ticket. Built from DOM nodes, never innerHTML with
// file or search content.
import type { CloseSearchResult, PingResult } from '../src/shared/protocol.ts'
import { readSearchDocument } from '../src/shared/search-document.ts'
import { lineHeightPx, type Typography } from '../src/shared/typography.ts'
import { failureText, request } from './bridge.ts'
import { paintStaticIcons } from './icons.ts'
import './tooltip.ts'

const status = document.getElementById('status') as HTMLDivElement
const query = document.getElementById('query') as HTMLInputElement

/** Uses the font of Orca's file editor for the preview. */
function applyTypography(t: Typography): void {
  const root = document.documentElement.style
  root.setProperty('--font-family', t.cssFontFamily)
  root.setProperty('--font-size', `${t.fontSize}px`)
  root.setProperty('--line-height', `${lineHeightPx(t)}px`)
  root.setProperty('--font-weight', t.fontWeight)
  root.setProperty('--ligatures', t.fontLigatures ? 'normal' : 'none')
}

function showStatus(text: string, error = false): void {
  status.textContent = text
  status.classList.toggle('err', error)
}

/** Focus on the consulta field with its text selected, ready for a new one. */
function focusQuery(): void {
  query.focus()
  query.select()
}

paintStaticIcons()

if (orca.host.has('editor.readTypography')) {
  orca.host.call('editor.readTypography').then(applyTypography, () => undefined)
  orca.on('editor.typography.changed', applyTypography)
}

// Each Ctrl+Shift+F writes a new document (new `openedAt`), also into an open
// tab: take its consulta and the focus again.
let lastOpenedAt = -1
orca.document?.onDidChange((doc) => {
  if (doc.content.kind !== 'text') return
  const search = readSearchDocument(doc.content.text)
  if (!search || search.openedAt === lastOpenedAt) return
  lastOpenedAt = search.openedAt
  query.value = search.query
  focusQuery()
})

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
  e.preventDefault()
  request<CloseSearchResult>('closeSearch').then(
    (res) => {
      if (!res.ok) showStatus(res.error, true)
    },
    (err) => showStatus(failureText(err), true)
  )
})

request<PingResult>('ping').then(
  (res) => showStatus(res.ok ? `Workspace: ${res.workspace.name}` : res.error, !res.ok),
  (err) => showStatus(failureText(err), true)
)

focusQuery()
