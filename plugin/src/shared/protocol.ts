// Shapes exchanged between the search tab (frame) and the worker through
// plugin.request. Pure types only: imported by both sides, so no node:* and no
// DOM here.

export type WorkspaceInfo = {
  id: string
  name: string
  /** Absolute workspace folder on the desktop machine. */
  path: string
}

/** A failed request, shown in the tab as a notice. */
export type Failure = {
  ok: false
  /** Readable one-line message. */
  error: string
}

export type Result<T> = ({ ok: true } & T) | Failure

export type PingResult = Result<{ workspace: WorkspaceInfo }>

/** What a search document (`.orcasearch`) holds: the search tab's initial state. */
export type SearchDocument = {
  version: 1
  /** Consulta shown (selected) when the tab opens. */
  query: string
  /** Modes: Cc, W and .* */
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
  /** Máscara de archivos: its checkbox and text. */
  mask: { enabled: boolean; text: string }
  /** When Ctrl+Shift+F wrote it (ms); a new value makes an open tab take the focus again. */
  openedAt: number
}

/** closeSearch: the tab asks to be closed (Esc). */
export type CloseSearchResult = Result<{}>
