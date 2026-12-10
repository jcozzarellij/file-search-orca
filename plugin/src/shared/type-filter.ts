// The selector de tipos as pure logic: what goes to ripgrep and what the tab
// filters itself, the counts per tipo de archivo, when a second exact search
// is needed (Truncado), and the texts of the selector button and the status
// line. Pure: no DOM, no node:*. Rules: "Filtrar y contar", "Truncado" and
// "Reglas de combinación" in docs/superpowers/specs/2026-12-10-ui-nativa-busqueda-design.md.
//
// The flow, per Consulta (live-search.ts runs it, with one cancellation):
// - Without a positive filter: the base search, `search` with
//   `mask: baseMask(selection)` (only negatives), is the list and counts the
//   menu. Checking a type then refilters it; if it came back truncated, the
//   exact search (`mask: exactMask(selection)`) runs too and replaces the list.
// - With one: the exact search runs first and is the list; then the base,
//   stopping at `baseLimit(selection)` (FILTERED_BASE_LIMIT), counts the menu
//   («≥ N» when cut). A rare Consulta on 18 000 files: ~210 ms with the types
//   instead of ~650 ms for the base, and the base no longer runs beside it.
// The tab shows `shownResult(base, exact, selection)` and counts the menu with
// `menuCounts(base, exact, selection)`.
import { FILE_TYPE_GROUPS, fileTypeById, fileTypeOf, typeGlobs, type FileType } from './file-types.ts'
import { parseMask } from './masks.ts'
import type { FileTypeCount, Match, Result, SearchResult } from './protocol.ts'

/** What the selector holds (persisted by type-prefs.ts). */
export type TypeSelection = {
  /** Checked type ids (`python`, `.vue`, `Dockerfile`), in the order they were checked. */
  types: string[]
  /** «Excluir: Archivos minificados» (`!*.min.*`). */
  excludeMinified: boolean
  /** The text of «Personalizada…» as typed: globs separated by commas, `!` excludes. */
  custom: string
}

/** The workspace's tipos de archivo as fileTypes answered them; `truncated`: the list was cut at FILE_TYPES_LIMIT. */
export type WorkspaceTypes = { types: readonly FileTypeCount[]; truncated: boolean }

/** The glob of «Excluir minificados». */
export const MINIFIED_GLOB = '!*.min.*'

/** Most workspace types the menu shows before «Más tipos…». */
export const MENU_VISIBLE_TYPES = 10

function customGlobs(selection: TypeSelection): { positive: string[]; negative: string[] } {
  const globs = parseMask(selection.custom) ?? []
  return { positive: globs.filter((g) => !g.startsWith('!')), negative: globs.filter((g) => g.startsWith('!')) }
}

function negatives(selection: TypeSelection): string[] {
  return [...(selection.excludeMinified ? [MINIFIED_GLOB] : []), ...customGlobs(selection).negative]
}

/** There are checked types or positive Personalizada globs: the list is narrowed in the tab. */
export function hasPositiveFilter(selection: TypeSelection): boolean {
  return selection.types.length > 0 || customGlobs(selection).positive.length > 0
}

/**
 * The filter differs from «Todos los archivos»: checked types or any
 * Personalizada glob («Excluir minificados» is the default and does not count).
 * The selector button stays highlighted while this is true.
 */
export function isFilterActive(selection: TypeSelection): boolean {
  return selection.types.length > 0 || parseMask(selection.custom) !== null
}

/** Most coincidencias of the base search while a positive filter is on (see baseLimit). */
export const FILTERED_BASE_LIMIT = 200

/**
 * `SearchInput.limit` of the base search: FILTERED_BASE_LIMIT with a positive
 * filter (the base then only counts the menu, «≥ N» when cut), else null
 * (the default limit, the list shows the base).
 */
export function baseLimit(selection: TypeSelection): number | null {
  return hasPositiveFilter(selection) ? FILTERED_BASE_LIMIT : null
}

/** `SearchInput.mask` of the base search: excluir minificados and Personalizada's `!` globs; null when none. */
export function baseMask(selection: TypeSelection): string[] | null {
  const globs = negatives(selection)
  return globs.length ? globs : null
}

/**
 * `SearchInput.mask` of the second, exact search: the checked types' globs and
 * Personalizada's positive globs, then the negatives (ripgrep lets the last
 * matching glob win, so they still exclude).
 */
export function exactMask(selection: TypeSelection): string[] {
  return [...typeGlobs(selection.types), ...customGlobs(selection).positive, ...negatives(selection)]
}

const globCache = new Map<string, RegExp>()

function globRegExp(glob: string): RegExp {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      const slashAfter = glob[i + 2] === '/'
      re += slashAfter ? '(?:.*/)?' : '.*'
      i += slashAfter ? 2 : 1
    } else if (c === '*') re += '[^/]*'
    else if (c === '?') re += '[^/]'
    else if (c === '[') {
      const end = glob.indexOf(']', i + 2)
      if (end < 0) {
        re += '\\['
        continue
      }
      let body = glob.slice(i + 1, end)
      if (body.startsWith('!')) body = '^' + body.slice(1)
      re += `[${body.replace(/\\/g, '\\\\')}]`
      i = end
    } else if (c === '{') {
      const end = glob.indexOf('}', i)
      if (end < 0) {
        re += '\\{'
        continue
      }
      re += `(?:${glob.slice(i + 1, end).split(',').map((p) => globRegExp(p).source.slice(1, -1)).join('|')})`
      i = end
    } else re += c.replace(/[.+^$()|\\\]}]/g, '\\$&')
  }
  return new RegExp(`^${re}$`)
}

/**
 * Whether a positive glob of Personalizada matches a path (relative, with `/`),
 * as ripgrep's `--glob` does: case-sensitive; without `/` it matches the file
 * name anywhere, with one it matches from the workspace root (a leading `/`
 * is allowed); `*`, `?`, `**`, `[...]`, `[!...]` and `{a,b}`.
 */
export function globMatches(glob: string, path: string): boolean {
  const g = glob.replace(/^\//, '')
  const subject = glob.includes('/') ? path : path.slice(path.lastIndexOf('/') + 1)
  let re = globCache.get(g)
  if (!re) globCache.set(g, (re = globRegExp(g)))
  return re.test(subject)
}

/**
 * The coincidencias the tab shows from the base: those of a checked type or
 * matching a positive Personalizada glob; all of them without a positive filter.
 */
export function filterMatches(matches: readonly Match[], selection: TypeSelection): Match[] {
  if (!hasPositiveFilter(selection)) return [...matches]
  const types = new Set(selection.types)
  const { positive } = customGlobs(selection)
  const keep = new Map<string, boolean>()
  const kept = (path: string) => {
    let k = keep.get(path)
    if (k === undefined) {
      const type = fileTypeOf(path)
      k = (type !== null && types.has(type.id)) || positive.some((g) => globMatches(g, path))
      keep.set(path, k)
    }
    return k
  }
  return matches.filter((m) => kept(m.path))
}

/** Coincidencias per type id (files without type count for none). */
export function countByType(matches: readonly Match[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const m of matches) {
    const type = fileTypeOf(m.path)
    if (type) counts.set(type.id, (counts.get(type.id) ?? 0) + 1)
  }
  return counts
}

/** The base came back truncated and something positive is filtered: ask ripgrep with exactMask. */
export function needsExactSearch(base: SearchResult, selection: TypeSelection): boolean {
  return base.ok && base.truncated && hasPositiveFilter(selection)
}

/** What the list and the status line show. */
export type ShownResult = Result<{
  matches: Match[]
  files: number
  total: number
  /** More coincidencias may exist: the total reads «N+». */
  truncated: boolean
  /** The exact search is still running: the status line adds «Buscando…». */
  pending: boolean
}>

/**
 * What the tab shows. Without a positive filter, the base. With one: the base
 * filtered when it is complete, else the exact search once it answered, else
 * (it runs) the truncated base filtered, a minimum (`truncated`) and `pending`.
 * The base may be null while only the exact search answered (it runs first
 * with a positive filter); with neither, an empty `pending` list.
 */
export function shownResult(base: SearchResult | null, exact: SearchResult | null, selection: TypeSelection): ShownResult {
  if (base && !base.ok) return base
  const filtered = (b: Extract<SearchResult, { ok: true }>, pending: boolean): ShownResult => {
    const matches = filterMatches(b.matches, selection)
    return { ok: true, matches, files: new Set(matches.map((m) => m.path)).size, total: matches.length, truncated: b.truncated, pending }
  }
  if (base && !needsExactSearch(base, selection)) return filtered(base, false)
  if (exact) return exact.ok ? { ...exact, pending: false } : exact
  if (base) return filtered(base, true)
  return { ok: true, matches: [], files: 0, total: 0, truncated: false, pending: true }
}

/** A count of the menu: exact, or a minimum shown «≥ N». */
export type TypeCount = { count: number; atLeast: boolean }

/** The menu's coincidencias per type for the current Consulta; any id answers (0 when absent). */
export type TypeCounts = { get: (id: string) => TypeCount }

/**
 * Coincidencias per type for the menu. From a complete base they are exact;
 * from a truncated one they are minimums, except the checked types once the
 * exact search answered (exact unless it truncated too). Null base (no
 * Consulta, or a failed search): null, the menu shows files instead.
 */
export function menuCounts(base: SearchResult | null, exact: SearchResult | null, selection: TypeSelection): TypeCounts | null {
  if (!base || !base.ok) return null
  const fromBase = countByType(base.matches)
  const useExact = needsExactSearch(base, selection) && exact !== null && exact.ok ? exact : null
  const fromExact = useExact ? countByType(useExact.matches) : null
  const checked = new Set(selection.types)
  return {
    get(id) {
      if (fromExact && useExact && checked.has(id)) return { count: fromExact.get(id) ?? 0, atLeast: useExact.truncated }
      return { count: fromBase.get(id) ?? 0, atLeast: base.truncated }
    }
  }
}

/** One type row of the selector menu. */
export type MenuType = {
  type: FileType
  /** Files of this type in the workspace; null until fileTypes answers. */
  files: number | null
  /** The number on the right: coincidencias with a Consulta («20», «≥ 20»), else files; null when unknown. */
  count: string | null
  /** A Consulta is shown and this type surely has no coincidencias in it (not a «≥ 0»; still selectable). */
  dimmed: boolean
  checked: boolean
}

/**
 * The type rows of the menu, in order: the workspace types by files (as
 * fileTypes answered them), then checked types missing from the workspace
 * (0 files, or unknown when fileTypes cut its list).
 * Before fileTypes answers (`workspace` null): the known groups, without
 * numbers. Show the first MENU_VISIBLE_TYPES and «Más tipos…» for the rest.
 */
export function menuTypes(args: {
  workspace: WorkspaceTypes | null
  selection: TypeSelection
  /** menuCounts(...) for the current Consulta; null without one. */
  counts: TypeCounts | null
}): MenuType[] {
  const { workspace, selection, counts } = args
  const checked = new Set(selection.types)
  const rows: MenuType[] = []
  const seen = new Set<string>()
  const add = (type: FileType | null, files: number | null) => {
    if (!type || seen.has(type.id)) return
    seen.add(type.id)
    const c = counts?.get(type.id)
    rows.push({
      type,
      files,
      count: c ? `${c.atLeast ? '≥ ' : ''}${c.count}` : files === null ? null : String(files),
      dimmed: c !== undefined && c.count === 0 && !c.atLeast,
      checked: checked.has(type.id)
    })
  }
  if (workspace) for (const t of workspace.types) add(fileTypeById(t.id), t.files)
  else for (const g of FILE_TYPE_GROUPS) add(g, null)
  for (const id of selection.types) add(fileTypeById(id), workspace && !workspace.truncated ? 0 : null)
  return rows
}

/** How a type is named in the button: its main extension (`.py`) or its file name (`Dockerfile`). */
function shortName(type: FileType): string {
  return type.extensions.length ? `.${type.extensions[0]}` : type.name
}

/** The selector's names of the filter: checked types, then Personalizada's globs. */
function filterNames(selection: TypeSelection): string[] {
  const types = selection.types.map((id) => fileTypeById(id)).filter((t): t is FileType => t !== null)
  return [...types.map((t) => t.name), ...(parseMask(selection.custom) ?? [])]
}

/** The selector button at the end of the field. `text` is plain text (textContent), `tooltip` the whole filter. */
export type PickerButton =
  | { kind: 'all'; text: string; tooltip: string }
  /** Draw `first`'s icon before the text (`.py +2`). */
  | { kind: 'types'; first: FileType; text: string; tooltip: string }
  /** Only Personalizada: its text (cut it with CSS ellipsis). */
  | { kind: 'custom'; text: string; tooltip: string }

export function pickerButton(selection: TypeSelection): PickerButton {
  const types = selection.types.map((id) => fileTypeById(id)).filter((t): t is FileType => t !== null)
  const tooltip = filterNames(selection).join(', ')
  if (types.length) {
    const more = types.length - 1
    return { kind: 'types', first: types[0], text: `${shortName(types[0])}${more ? ` +${more}` : ''}`, tooltip }
  }
  const custom = parseMask(selection.custom)
  if (custom) return { kind: 'custom', text: custom.join(', '), tooltip }
  return { kind: 'all', text: 'Todos', tooltip: 'Todos los archivos' }
}

/**
 * «Filtrado por: Python, HTML» for the status line ('' without an active
 * filter). A checked type the workspace has no files of reads «Python (sin
 * archivos aquí)»; `workspace` null (fileTypes not answered yet) or cut
 * (`truncated`) marks none.
 */
export function filterLabel(selection: TypeSelection, workspace: WorkspaceTypes | null): string {
  if (!isFilterActive(selection)) return ''
  const present = workspace && !workspace.truncated ? new Set(workspace.types.filter((t) => t.files > 0).map((t) => t.id)) : null
  const types = selection.types
    .map((id) => fileTypeById(id))
    .filter((t): t is FileType => t !== null)
    .map((t) => (present && !present.has(t.id) ? `${t.name} (sin archivos aquí)` : t.name))
  return `Filtrado por: ${[...types, ...(parseMask(selection.custom) ?? [])].join(', ')}`
}
