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
  /** When Ctrl+Shift+F wrote it (ms); a new value makes an open tab take the focus again. */
  openedAt: number
}


/** search: the consulta with its modes and the globs of the selector de tipos. */
export type SearchInput = {
  /** Consulta; empty (or only spaces) answers with no coincidencias. */
  query: string
  /** Modes Cc, W and .* (literal when false). */
  caseSensitive?: boolean
  wholeWord?: boolean
  regex?: boolean
  /**
   * ripgrep globs (`*.py`, `!*.min.*`); null or empty = every file. The tab sends
   * baseMask(...) or exactMask(...) from shared/type-filter.ts.
   */
  mask?: string[] | null
  /** Most coincidencias returned (default SEARCH_LIMIT). */
  limit?: number
  /**
   * Set by the tab to get the first coincidencias before the answer: the
   * worker posts SEARCH_PARTIAL_EVENT ({ id: partialId, result }) to the
   * asking tab while ripgrep runs (see `search.ts`).
   */
  partialId?: string
}

/** The worker's post with the coincidencias found so far of a search that runs. */
export const SEARCH_PARTIAL_EVENT = 'search.partial'

/** Payload of SEARCH_PARTIAL_EVENT: `result` is in path order and always `truncated` (more may come). */
export type SearchPartial = { id: string; result: SearchResult }

/** open: a coincidencia opened in an Orca tab at its line and column. */
export type OpenInput = {
  /** Relative to the workspace root. */
  path: string
  /** 1-based. */
  line: number
  /** 1-based (UTF-16 code units, as in Match). */
  column: number
}

export type OpenResult = Result<{}>

/** Default most coincidencias of one search. */
export const SEARCH_LIMIT = 1000

/** One coincidencia: a line of a file where the consulta appears. */
export type Match = {
  /** Relative to the workspace root, separated with `/`. */
  path: string
  /** 1-based line number. */
  line: number
  /** 1-based column (UTF-16 code units) of the first hit in the full line. */
  column: number
  /** The line, without its line break, trimmed around the hit when long (`…` marks a cut). */
  text: string
  /** Highlighted [start, end) ranges in `text` (UTF-16 code units), in order. */
  ranges: [number, number][]
}

export type SearchResult = Result<{
  /** In file order, then line order. */
  matches: Match[]
  /** Files with at least one returned coincidencia. */
  files: number
  /** Coincidencias returned (= matches.length). */
  total: number
  /** More coincidencias exist beyond `limit`. */
  truncated: boolean
}>

/** preview: the lines of a file around a coincidencia (the range is [line - before, line + after]). */
export type PreviewInput = {
  /** Relative to the workspace root. */
  path: string
  /** 1-based. */
  line: number
  before: number
  after: number
}

export type PreviewResult = Result<{
  /** 1-based number of lines[0]. */
  first: number
  /** The lines, without line breaks; very long ones cut with `…`. */
  lines: string[]
  /** The file begins at lines[0] (first is 1). */
  atStart: boolean
  /** The file ends with lines[last]. */
  atEnd: boolean
  /**
   * The colour state lines[0] starts in (highlightLines in shared/highlight.ts),
   * from the file's start or, deep in a long file, from STATE_CONTEXT_LINES above.
   */
  state: string
}>

/**
 * resolveTarget: the Destinos of a token under Ctrl+click in the Vista previa
 * (its kind and text come from tokenAt in shared/tokens.ts).
 */
export type ResolveTargetInput = {
  /** `path`: a template, static or root path; `symbol`: a Python symbol (#11). */
  kind: 'path' | 'symbol'
  /** The path as written between the quotes, or the identifier. */
  text: string
  /** The file shown in the Vista previa, relative to the workspace root (its imports matter for symbols). */
  from?: string
}

/** A Destino: a file and a position in it. */
export type Target = {
  /** Relative to the workspace root, separated with `/`. */
  path: string
  /** 1-based. */
  line: number
  /** 1-based (UTF-16 code units). */
  column: number
}

export type ResolveTargetResult = Result<{
  /** In path order; empty when nothing was found. At most TARGETS_LIMIT. */
  targets: Target[]
}>

/** Most Destinos one resolveTarget answer carries. */
export const TARGETS_LIMIT = 50

/** Most lines one preview answer carries. */
export const PREVIEW_MAX_LINES = 400
/** Longest line kept in a preview, in UTF-16 code units. */
export const PREVIEW_MAX_LINE_LENGTH = 1000

/** One tipo de archivo of the workspace and how many files it has (see shared/file-types.ts for the ids). */
export type FileTypeCount = {
  /** Type id: `python`, `.vue`, `Dockerfile` (fileTypeById reads it back). */
  id: string
  files: number
}

/**
 * fileTypes (no input): the workspace files by type, as `rg --files` lists
 * them with the same rules as search. Files without type (`LICENSE`) count
 * only in `files`.
 */
export type FileTypesResult = Result<{
  /** Most files first; ties by type name. At most FILE_TYPES_LIMIT. */
  types: FileTypeCount[]
  /** Every file listed, with or without type. */
  files: number
  /** There were more types than FILE_TYPES_LIMIT: `types` lacks the smallest ones. */
  truncated: boolean
}>

/** Most types one fileTypes answer carries. */
export const FILE_TYPES_LIMIT = 500


/** themeColors: the frame's colours (computed --orca-* values) and colour scheme (`<html class>`). */
export type ThemeColorsInput = {
  scheme: 'dark' | 'light'
  colors: { background?: string; foreground?: string; primary?: string }
}

/** How a scope of shared/highlight.ts is painted: `#rrggbb[aa]` and/or `italic bold underline strikethrough`. */
export type ScopeStyle = { foreground?: string; fontStyle?: string }

export type ThemeColorsResult = Result<{
  /** The installed theme found (`plugin:<plugin>/<theme>`); null: a default palette for the scheme. */
  theme: string | null
  /** By scope (SCOPES of shared/highlight.ts); a scope missing takes the editor foreground. */
  styles: Record<string, ScopeStyle>
}>