// Search while typing: each change of the consulta, a mode or the máscara waits
// a moment, then runs one search; a newer change cancels the one in progress
// (its signal kills ripgrep in the worker) and a late answer is dropped. Pure
// timers and AbortControllers, no DOM: the tab plugs in the request and draws
// the states.
import type { SearchInput, SearchResult } from './protocol.ts'
import type { ListState } from './results.ts'

/** What the tab searches with: the consulta, its modes and the máscara (limit: the worker's default). */
export type LiveInput = Required<Omit<SearchInput, 'limit'>>

export type LiveSearch = {
  /** Changes part of the input (consulta, a mode, the máscara) and searches again after the wait. */
  set: (patch: Partial<LiveInput>) => void
  /** The current input. */
  input: () => LiveInput
  /** Cancels any wait or search in progress. */
  dispose: () => void
}

export type LiveSearchOptions = {
  /** Wait after the last change before searching. */
  delayMs: number
  /** The request; aborting `signal` cancels it. May reject (the bridge failed). */
  run: (input: LiveInput, signal: AbortSignal) => Promise<SearchResult>
  onState: (state: ListState, input: LiveInput) => void
}

export const EMPTY_INPUT: LiveInput = { query: '', caseSensitive: false, wholeWord: false, regex: false, mask: null }

export function createLiveSearch(options: LiveSearchOptions): LiveSearch {
  let current: LiveInput = { ...EMPTY_INPUT }
  let timer: ReturnType<typeof setTimeout> | null = null
  let inFlight: AbortController | null = null

  const cancel = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    inFlight?.abort()
    inFlight = null
  }

  const start = async () => {
    timer = null
    const input = current
    const controller = new AbortController()
    inFlight = controller
    options.onState({ kind: 'searching' }, input)
    let result: SearchResult
    try {
      result = await options.run(input, controller.signal)
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
    if (controller.signal.aborted) return
    inFlight = null
    options.onState({ kind: 'done', result }, input)
  }

  return {
    set(patch) {
      current = { ...current, ...patch }
      cancel()
      if (!current.query.trim()) {
        options.onState({ kind: 'idle' }, current)
        return
      }
      timer = setTimeout(start, options.delayMs)
    },
    input: () => current,
    dispose: cancel
  }
}
