// The tab <-> worker seam. Each handler gets its input and a context that
// resolves the workspace lazily; it returns a JSON result. Expected failures
// (no workspace, remote workspace) become `{ ok: false, error }` results so the
// tab can show them as notices; anything else is a bug and is rethrown.
import type { OrcaWorkerApi } from 'orca/worker'
import { WorkspaceError, resolveWorkspace } from './workspace.ts'
import type { Failure, WorkspaceInfo } from './shared/protocol.ts'

export type HandlerContext = {
  orca: OrcaWorkerApi
  signal: AbortSignal
  /** The id of the asking tab (or panel), for `orca.panels.post(..., { panel })`. */
  panel?: string
  /** The workspace the request is about (focused one unless input.workspaceId). */
  workspace: () => Promise<WorkspaceInfo>
}

export type Handler = (input: any, ctx: HandlerContext) => unknown | Promise<unknown>

export function toFailure(err: unknown): Failure | null {
  if (err instanceof WorkspaceError) return { ok: false, error: err.message }
  return null
}

export function registerHandlers(orca: OrcaWorkerApi, handlers: Record<string, Handler>): void {
  for (const [name, handler] of Object.entries(handlers)) {
    orca.panels.handle(name, async (input, { signal, panel }) => {
      const data = (input ?? {}) as Record<string, unknown>
      let workspace: Promise<WorkspaceInfo> | undefined
      const ctx: HandlerContext = {
        orca,
        signal,
        panel: panel?.id,
        workspace: () => (workspace ??= resolveWorkspace(orca, data.workspaceId as string | undefined, signal))
      }
      try {
        return (await handler(data, ctx)) as any
      } catch (err) {
        const failure = toFailure(err)
        if (failure) return failure
        orca.log(`handler ${name} failed: ${(err as Error)?.stack ?? err}`)
        throw err
      }
    })
  }
}
