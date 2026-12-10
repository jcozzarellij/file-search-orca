// The search document (`.orcasearch`, JSON): the initial state of the search
// tab, written by the worker on Ctrl+Shift+F and read by the tab. Pure: used by
// both sides.
import type { SearchDocument } from './protocol.ts'

const DEFAULT_DOCUMENT: Omit<SearchDocument, 'openedAt'> = {
  version: 1,
  query: '',
  caseSensitive: false,
  wholeWord: false,
  regex: false,
  mask: { enabled: false, text: '' }
}

/** Reads a search document back; null when the text is not one. */
export function readSearchDocument(text: string): SearchDocument | null {
  let raw: any
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return null
  const bool = (v: unknown) => v === true
  return {
    version: 1,
    query: typeof raw.query === 'string' ? raw.query : '',
    caseSensitive: bool(raw.caseSensitive),
    wholeWord: bool(raw.wholeWord),
    regex: bool(raw.regex),
    mask: {
      enabled: bool(raw.mask?.enabled),
      text: typeof raw.mask?.text === 'string' ? raw.mask.text : ''
    },
    openedAt: typeof raw.openedAt === 'number' ? raw.openedAt : 0
  }
}

/**
 * The document to write on Ctrl+Shift+F: the previous one's consulta, modes and
 * mask, with `query` (selected text) as consulta when given. `openedAt` changes
 * on every open, so an open tab always gets a new document and takes the focus.
 */
export function initialSearchDocument(previous: SearchDocument | null, query: string | undefined, openedAt: number): SearchDocument {
  const base = previous ?? { ...DEFAULT_DOCUMENT, openedAt: 0 }
  return { ...base, query: query && query.trim() ? query : base.query, openedAt }
}
