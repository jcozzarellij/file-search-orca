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
