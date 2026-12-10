// The `fileTypes` handler: how many files of each tipo de archivo the
// workspace has, for the selector de tipos. Lists them with `rg --files` and
// WORKSPACE_FILTERS, the same rules as search (.gitignore, hidden files, never
// .git nor the search document's folder).
import type { HandlerContext } from './handlers.ts'
import { listFiles } from './ripgrep.ts'
import { fileTypeById, fileTypeOf } from './shared/file-types.ts'
import { FILE_TYPES_LIMIT } from './shared/protocol.ts'
import type { FileTypesResult } from './shared/protocol.ts'

/** Counts `root`'s files by type; the core of the handler. */
export async function fileTypesOf(root: string, signal: AbortSignal): Promise<FileTypesResult> {
  const listed = await listFiles(root, signal)
  if (!listed.ok) return listed
  const counts = new Map<string, number>()
  for (const path of listed.files) {
    const type = fileTypeOf(path)
    if (type) counts.set(type.id, (counts.get(type.id) ?? 0) + 1)
  }
  const name = (id: string) => fileTypeById(id)?.name ?? id
  const types = [...counts]
    .map(([id, files]) => ({ id, files }))
    .sort((a, b) => b.files - a.files || name(a.id).localeCompare(name(b.id)))
  return { ok: true, types: types.slice(0, FILE_TYPES_LIMIT), files: listed.files.length, truncated: types.length > FILE_TYPES_LIMIT }
}

export async function fileTypesHandler(_input: unknown, ctx: HandlerContext): Promise<FileTypesResult> {
  const workspace = await ctx.workspace()
  return fileTypesOf(workspace.path, ctx.signal)
}
