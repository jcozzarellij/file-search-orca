// `preview`: the lines of a file around a coincidencia, for the Vista previa.
// The path is relative to the workspace root; anything that leaves it is refused.
import { readFile, stat } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import type { HandlerContext } from './handlers.ts'
import { insideRoot, realRoot } from './root-paths.ts'
import { highlightLines, languageOf } from './shared/highlight.ts'
import { PREVIEW_MAX_LINES, PREVIEW_MAX_LINE_LENGTH, type PreviewInput, type PreviewResult } from './shared/protocol.ts'

/** Larger files are not previewed. */
const MAX_FILE_BYTES = 20 * 1024 * 1024
/**
 * Lines tokenized above a window for the colour state it starts in. Past them a
 * comment or string longer than this that crosses the window's top is missed
 * (it colours as code until it closes): a cheap bound for a 100-line chunk.
 */
export const STATE_CONTEXT_LINES = 2000


function whole(n: unknown, fallback: number): number {
  return Number.isInteger(n) && (n as number) >= 0 ? (n as number) : fallback
}

export async function previewHandler(input: PreviewInput, ctx: HandlerContext): Promise<PreviewResult> {
  const root = realRoot((await ctx.workspace()).path)
  if (typeof input.path !== 'string' || !insideRoot(root, input.path)) {
    return { ok: false, error: 'La ruta está fuera del workspace' }
  }
  const file = resolve(root, input.path)
  // A symlink inside the workspace must not lead out of it.
  if (!insideRoot(root, relative(root, realRoot(file)))) return { ok: false, error: 'La ruta está fuera del workspace' }

  let buffer: Buffer
  try {
    if ((await stat(file)).size > MAX_FILE_BYTES) return { ok: false, error: 'El archivo es demasiado grande para la vista previa' }
    buffer = await readFile(file, { signal: ctx.signal })
  } catch (err) {
    if (ctx.signal.aborted) throw err
    return { ok: false, error: 'No se pudo leer el archivo' }
  }
  if (buffer.subarray(0, 8192).includes(0)) return { ok: false, error: 'Archivo binario: sin vista previa' }

  const all = buffer.toString('utf8').split(/\r\n|\n|\r/)
  if (all.length > 1 && all[all.length - 1] === '') all.pop()

  const line = Math.min(Math.max(1, whole(input.line, 1)), all.length)
  let first = Math.max(1, line - whole(input.before, 0))
  let last = Math.min(all.length, line + whole(input.after, 0))
  // Over the cap, keep a window that still holds the requested line.
  if (last - first + 1 > PREVIEW_MAX_LINES) {
    first = Math.max(first, line - PREVIEW_MAX_LINES / 2)
    last = Math.min(last, first + PREVIEW_MAX_LINES - 1)
  }
  const lines = all.slice(first - 1, last).map((l) => (l.length > PREVIEW_MAX_LINE_LENGTH ? l.slice(0, PREVIEW_MAX_LINE_LENGTH - 1) + '…' : l))
  const from = Math.max(0, first - 1 - STATE_CONTEXT_LINES)
  const { state } = highlightLines(languageOf(input.path), all.slice(from, first - 1))
  return { ok: true, first, lines, atStart: first === 1, atEnd: last >= all.length, state }
}
