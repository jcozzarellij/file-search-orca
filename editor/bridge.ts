// What every module of the search tab uses to talk to the worker: typed
// requests, plus the text shown when a request fails in the bridge.
import type { JsonValue } from 'orca/host'

/** A request's input: JSON fields; optional ones may be left undefined. */
export type RequestInput = { [key: string]: JsonValue | undefined }

/**
 * Typed plugin.request: the worker's handlers answer with the shapes in
 * shared/protocol.ts. `signal` cancels the request; the worker handler's own
 * signal aborts too (ripgrep is killed).
 */
export async function request<T>(
  name: string,
  input: RequestInput = {},
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<T> {
  // Orca refuses an undefined field (invalid_params: "Invalid input"), so drop them here, as JSON would.
  const fields = Object.entries(input).filter(([, v]) => v !== undefined)
  return (await orca.plugin.request(name, Object.fromEntries(fields) as JsonValue, options)) as T
}

/** A request that failed in the bridge (timeout, worker crashed), as the tab's notices say it. */
export function failureText(err: unknown): string {
  const e = (typeof err === 'object' && err !== null ? err : {}) as { code?: unknown; message?: unknown }
  const code = typeof e.code === 'string' ? e.code : 'error'
  const message = typeof e.message === 'string' ? e.message : String(err)
  return `El worker no respondió (${code}): ${message}`
}
