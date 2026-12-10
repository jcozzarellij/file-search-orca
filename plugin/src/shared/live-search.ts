// Search while typing, with the selector de tipos' two searches:
// - the base search: each change of the consulta, a mode or the negative part
//   of the selection (excluir minificados, Personalizada's `!` globs) waits a
//   moment, then runs `search` with baseMask(selection);
// - the exact search: when the base came back truncated and the selection has
//   a positive filter (needsExactSearch), a second `search` with
//   exactMask(selection), started at once.
// Checking or unchecking types only refilters (no new base search) and starts,
// replaces or drops the exact search. A newer change cancels whatever is in
// progress (its signal kills ripgrep in the worker): a new key cancels both
// searches, and a late answer is dropped. Pure timers and AbortControllers, no
// DOM: the tab plugs in the request and draws the states.
import type { SearchInput, SearchResult } from './protocol.ts'
import { baseMask, exactMask, needsExactSearch, type TypeSelection } from './type-filter.ts'

/** What the tab searches with: the consulta, its modes and the selector de tipos. */
export type LiveInput = {
  query: string
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
  selection: TypeSelection
}

/**
 * Where the list is:
 * - idle: no consulta;
 * - searching: the base search runs (keep the old rows meanwhile);
 * - done: the base answered. `exact` is the exact search's answer once it
 *   arrived (null while it runs or when not needed); `exactPending` says it
 *   runs. Draw it with shownResult(base, exact, input.selection) and count the
 *   menu with menuCounts(base, exact, input.selection) (type-filter.ts).
 * Every selection change with a base answered emits a new `done`.
 */
export type LiveState =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'done'; base: SearchResult; exact: SearchResult | null; exactPending: boolean }

export type LiveSearch = {
  /** Changes part of the input; searches again (after the wait) only if the base search changes. */
  set: (patch: Partial<LiveInput>) => void
  /** The current input. */
  input: () => LiveInput
  /** Cancels any wait or search in progress. */
  dispose: () => void
}

export type LiveSearchOptions = {
  /** Wait after the last change before the base search. */
  delayMs: number
  /** One `search` request; aborting `signal` cancels it. May reject (the bridge failed). */
  run: (input: SearchInput, signal: AbortSignal) => Promise<SearchResult>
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
  return { query, caseSensitive, wholeWord, regex, mask: baseMask(input.selection) }
}

const sameRequest = (a: SearchInput, b: SearchInput) => JSON.stringify(a) === JSON.stringify(b)

async function runSafely(options: LiveSearchOptions, input: SearchInput, signal: AbortSignal): Promise<SearchResult> {
  try {
    return await options.run(input, signal)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function createLiveSearch(options: LiveSearchOptions): LiveSearch {
  let current: LiveInput = { ...EMPTY_INPUT }
  let timer: ReturnType<typeof setTimeout> | null = null
  let baseInFlight: AbortController | null = null
  let exactInFlight: AbortController | null = null
  /** The answered base and the request it answered; null until one answers. */
  let base: { request: SearchInput; result: SearchResult } | null = null
  let exact: SearchResult | null = null

  const cancelExact = () => {
    exactInFlight?.abort()
    exactInFlight = null
    exact = null
  }
  const cancelAll = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    baseInFlight?.abort()
    baseInFlight = null
    base = null
    cancelExact()
  }

  const emitDone = () => {
    if (!base) return
    options.onState({ kind: 'done', base: base.result, exact, exactPending: exactInFlight !== null }, current)
  }

  /** With the base answered: starts the exact search if needed (cancelling an older one), then reports. */
  const refilter = () => {
    if (!base) return
    cancelExact()
    if (needsExactSearch(base.result, current.selection)) {
      const controller = new AbortController()
      exactInFlight = controller
      const request: SearchInput = { ...base.request, mask: exactMask(current.selection) }
      void runSafely(options, request, controller.signal).then((result) => {
        if (controller.signal.aborted) return
        exactInFlight = null
        exact = result
        emitDone()
      })
    }
    emitDone()
  }

  const startBase = async () => {
    timer = null
    const request = baseRequest(current)
    const controller = new AbortController()
    baseInFlight = controller
    options.onState({ kind: 'searching' }, current)
    const result = await runSafely(options, request, controller.signal)
    if (controller.signal.aborted) return
    baseInFlight = null
    base = { request, result }
    refilter()
  }

  return {
    set(patch) {
      const before = baseRequest(current)
      current = { ...current, ...patch }
      if (!current.query.trim()) {
        cancelAll()
        options.onState({ kind: 'idle' }, current)
        return
      }
      const after = baseRequest(current)
      // Only the positive part of the selection changed: refilter what is there.
      if (sameRequest(before, after) && (base || baseInFlight || timer !== null)) {
        refilter()
        return
      }
      cancelAll()
      timer = setTimeout(startBase, options.delayMs)
    },
    input: () => current,
    dispose: cancelAll
  }
}
