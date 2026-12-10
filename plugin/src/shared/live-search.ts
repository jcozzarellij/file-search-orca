// Search while typing, with the selector de tipos' two searches:
// - the base search: `search` with baseMask(selection) (the modes, excluir
//   minificados, Personalizada's `!` globs). Without a positive filter it is
//   the list. With one it only counts the menu, so it stops at
//   baseLimit(selection) and runs after the exact search;
// - the exact search: with a positive filter (checked types, Personalizada's
//   positive globs), `search` with exactMask(selection). It is the list: on
//   18 000 files a rare consulta answers in ~210 ms with the types, ~650 ms
//   without them. A complete base makes it unnecessary (the tab filters it).
// Each change of the consulta, a mode or the negative part of the selection
// waits a moment, then starts a new search (a new `search` number). The list's
// search reports the coincidencias found so far as `searching` with a
// `partial` (the worker posts them; see `search.ts`). Checking or unchecking
// types keeps the search: the answered base is refiltered when it covers the
// selection, and the exact search is started, replaced or dropped. A newer
// change cancels whatever is in progress (its signal kills ripgrep in the
// worker), and a late answer is dropped. Pure timers and AbortControllers, no
// DOM: the tab plugs in the request and draws the states.
import type { SearchInput, SearchResult } from './protocol.ts'
import { baseLimit, baseMask, exactMask, hasPositiveFilter, type TypeSelection } from './type-filter.ts'

/** What the tab searches with: the consulta, its modes and the selector de tipos. */
export type LiveInput = {
  query: string
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
  selection: TypeSelection
}

/**
 * Where the list is. `search` numbers the search a state belongs to: the same
 * number again is the same search refiltered, answered or completed (keep the
 * selection and the collapsed files); a new number is a new list.
 * - idle: no consulta;
 * - searching: nothing answered yet (keep the old rows meanwhile); `partial`,
 *   when present, is what the list's search found so far (truncated: more may
 *   come): draw it with shownResult(partial, null, input.selection);
 * - done: the base or the exact search answered (`null` the one that did not,
 *   `exactPending`/`basePending` the ones that run). Draw it with
 *   shownResult(base, exact, input.selection) and count the menu with
 *   menuCounts(base, exact, input.selection) (type-filter.ts).
 * Every selection change with an answer emits a new `done`.
 */
export type LiveState =
  | { kind: 'idle' }
  | { kind: 'searching'; search: number; partial?: SearchResult }
  | {
      kind: 'done'
      search: number
      base: SearchResult | null
      exact: SearchResult | null
      exactPending: boolean
      basePending: boolean
    }

export type LiveSearch = {
  /** Changes part of the input; searches again (after the wait) only if the search changes. */
  set: (patch: Partial<LiveInput>) => void
  /** The current input. */
  input: () => LiveInput
  /** Cancels any wait or search in progress. */
  dispose: () => void
}

export type LiveSearchOptions = {
  /** Wait after the last change before searching. */
  delayMs: number
  /**
   * One `search` request; aborting `signal` cancels it. May reject (the bridge
   * failed). `onPartial`, given for the list's search only, takes what the
   * worker found so far.
   */
  run: (input: SearchInput, signal: AbortSignal, onPartial?: (partial: SearchResult) => void) => Promise<SearchResult>
  /** Each new state, with the input it belongs to. */
  onState: (state: LiveState, input: LiveInput) => void
}

export const EMPTY_INPUT: LiveInput = {
  query: '',
  caseSensitive: false,
  wholeWord: false,
  regex: false,
  selection: { types: [], excludeMinified: true, custom: '' }
}

/** The `search` request of the base search. */
function baseRequest(input: LiveInput): SearchInput {
  const { query, caseSensitive, wholeWord, regex } = input
  const request: SearchInput = { query, caseSensitive, wholeWord, regex, mask: baseMask(input.selection) }
  const limit = baseLimit(input.selection)
  if (limit !== null) request.limit = limit
  return request
}

/** The `search` request of the exact search. */
function exactRequest(input: LiveInput): SearchInput {
  const { query, caseSensitive, wholeWord, regex } = input
  return { query, caseSensitive, wholeWord, regex, mask: exactMask(input.selection) }
}

/** What makes a new search: the base request without its limit. */
const searchKey = (input: LiveInput) => {
  const { limit: _l, ...rest } = baseRequest(input)
  return JSON.stringify(rest)
}

/** The base answered everything there is (or failed: any other search would fail the same). */
export const baseComplete = (base: SearchResult) => !base.ok || !base.truncated

/** A base search sent as `have` (answered `result`, or running) serves `need`: no lower limit, or it came back complete. */
function covers(have: SearchInput, result: SearchResult | null, need: SearchInput): boolean {
  if (have.limit === undefined || (need.limit !== undefined && have.limit >= need.limit)) return true
  return result !== null && baseComplete(result)
}

async function runSafely(
  options: LiveSearchOptions,
  input: SearchInput,
  signal: AbortSignal,
  onPartial?: (partial: SearchResult) => void
): Promise<SearchResult> {
  try {
    return await options.run(input, signal, onPartial)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

type InFlight = { controller: AbortController; request: SearchInput }

export function createLiveSearch(options: LiveSearchOptions): LiveSearch {
  let current: LiveInput = { ...EMPTY_INPUT }
  let timer: ReturnType<typeof setTimeout> | null = null
  /** The number of the search in progress, and its key (null: none). */
  let search = 0
  let key: string | null = null
  let baseInFlight: InFlight | null = null
  let exactInFlight: InFlight | null = null
  let base: { request: SearchInput; result: SearchResult } | null = null
  let exact: SearchResult | null = null

  const cancelBase = () => {
    baseInFlight?.controller.abort()
    baseInFlight = null
    base = null
  }
  const cancelExact = () => {
    exactInFlight?.controller.abort()
    exactInFlight = null
    exact = null
  }
  const cancelAll = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    key = null
    cancelBase()
    cancelExact()
  }

  const emitDone = () => {
    if (!base && !exact) return
    options.onState(
      {
        kind: 'done',
        search,
        base: base?.result ?? null,
        exact,
        exactPending: exactInFlight !== null,
        basePending: baseInFlight !== null
      },
      current
    )
  }

  /** The list's partials while nothing answered yet; dropped once `controller` is not current. */
  const partialsOf = (controller: AbortController) => (partial: SearchResult) => {
    const running = baseInFlight?.controller === controller || exactInFlight?.controller === controller
    if (!running || base || exact) return
    options.onState({ kind: 'searching', search, partial }, current)
  }

  /** The list needs the exact search: a positive filter, and no complete base to filter. */
  const exactNeeded = () => hasPositiveFilter(current.selection) && !(base && baseComplete(base.result))

  /** Starts what the current input still needs: the exact search for the list, then the base for the menu. */
  const proceed = () => {
    if (exactNeeded() && !exact && !exactInFlight) {
      startExact()
      return // the base, if missing, starts when it answers: the list goes first
    }
    if (!base && !baseInFlight) startBase()
  }

  const startExact = () => {
    const controller = new AbortController()
    exactInFlight = { controller, request: exactRequest(current) }
    const isList = !base
    void runSafely(options, exactInFlight.request, controller.signal, isList ? partialsOf(controller) : undefined).then((result) => {
      if (controller.signal.aborted) return
      exactInFlight = null
      exact = result
      proceed()
      emitDone()
    })
  }

  const startBase = () => {
    const controller = new AbortController()
    baseInFlight = { controller, request: baseRequest(current) }
    const isList = !hasPositiveFilter(current.selection)
    const request = baseInFlight.request
    void runSafely(options, request, controller.signal, isList ? partialsOf(controller) : undefined).then((result) => {
      if (controller.signal.aborted) return
      baseInFlight = null
      base = { request, result }
      // A complete base is the list, filtered: the exact search is not needed.
      if (baseComplete(result) && exactInFlight) cancelExact()
      proceed()
      emitDone()
    })
  }

  const startSearch = () => {
    timer = null
    search++
    key = searchKey(current)
    options.onState({ kind: 'searching', search }, current)
    proceed()
  }

  return {
    set(patch) {
      current = { ...current, ...patch }
      if (!current.query.trim()) {
        cancelAll()
        options.onState({ kind: 'idle' }, current)
        return
      }
      if (searchKey(current) !== key) {
        cancelAll()
        timer = setTimeout(startSearch, options.delayMs)
        return
      }
      if (timer !== null) return // the search waiting to start reads the new selection
      // Only the positive part of the selection changed: keep the search.
      const need = baseRequest(current)
      if (base && !covers(base.request, base.result, need)) cancelBase()
      if (baseInFlight && !covers(baseInFlight.request, null, need)) cancelBase()
      cancelExact()
      if (!base && !baseInFlight && !hasPositiveFilter(current.selection)) {
        // The base is the list again but was cut for the menu: a new list.
        cancelAll()
        startSearch()
        return
      }
      proceed()
      emitDone()
    },
    input: () => current,
    dispose: cancelAll
  }
}
