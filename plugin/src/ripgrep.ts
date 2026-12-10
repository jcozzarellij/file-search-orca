// The ripgrep the plugin ships: `bin/rg.exe` (Windows x64, ripgrep 15 with
// PCRE2, licenses in `bin/licenses/`). Elsewhere, the `rg` on the PATH. It is a
// real .exe, so processExecutor starts it directly (no cmd.exe). Also what every
// ripgrep caller shares: which files of the workspace it looks at, its paths,
// its failures and `rg --files`.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { processExecutor } from './process.ts'
import type { ProcessResult } from './process.ts'
import { GIT_DOCUMENT_FOLDER, HIDDEN_DOCUMENT_FOLDER } from './search-location.ts'

/** Absolute path of the bundled rg.exe. */
export const BUNDLED_RIPGREP = fileURLToPath(new URL('../bin/rg.exe', import.meta.url))

let bundledPath = BUNDLED_RIPGREP

/** Test seam: points the bundled rg.exe somewhere else; returns the restore function. */
export function setBundledRipgrep(path: string): () => void {
  const previous = bundledPath
  bundledPath = path
  return () => {
    bundledPath = previous
  }
}

/** The ripgrep commands to try, in order: the bundled rg.exe (Windows, if present), then `rg` on the PATH. */
export function ripgrepCommands(platform: string = process.platform): string[] {
  return platform === 'win32' && existsSync(bundledPath) ? [bundledPath, 'rg'] : ['rg']
}

export type RipgrepRun = {
  args: string[]
  cwd: string
  signal: AbortSignal
  /** Each piece of stdout as it arrives. */
  onStdout?: (chunk: string) => void
}

export const NO_RIPGREP =
  'No se encontró ripgrep: falta el rg.exe incluido en el plugin y no hay un `rg` en el PATH. Instala ripgrep o reinstala el plugin.'

/**
 * Runs ripgrep with the first command that can start; resolves with its exit
 * code and output, never rejects. If none can start the answer is code -1 with
 * NO_RIPGREP.
 */
export async function runRipgrep(run: RipgrepRun): Promise<ProcessResult> {
  for (const command of ripgrepCommands()) {
    const res = await processExecutor(command, [], { viaShell: false })({ ...run, input: '' })
    if (!res.notFound || run.signal.aborted) return res
  }
  return { code: -1, stdout: '', stderr: NO_RIPGREP }
}

/**
 * Which files of the workspace every search looks at: hidden ones too
 * (`.github/`, `.env.example`), respecting .gitignore, never `.git` (the folder
 * of a checkout or the file of a linked worktree) nor the search document's
 * folder.
 */
export const WORKSPACE_FILTERS = [
  '--hidden',
  '--glob', '!.git',
  '--glob', `!/${HIDDEN_DOCUMENT_FOLDER}/`,
  '--glob', `!/${GIT_DOCUMENT_FOLDER}/`
]

/** A path as ripgrep prints it under `.` (`./docencia\views.py`) -> `docencia/views.py`. */
export function ripgrepPath(printed: string): string {
  return printed.replace(/\\/g, '/').replace(/^\.\//, '')
}

/** Path order, then line order: how coincidencias and Destinos are listed. */
export function byPathAndLine(a: { path: string; line: number }, b: { path: string; line: number }): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line
}

/** A failed ripgrep run as one readable message: NO_RIPGREP as is, else `ripgrep: <its first error lines>`. */
export function ripgrepFailure(res: { code: number; stderr: string }): string {
  if (res.stderr === NO_RIPGREP) return NO_RIPGREP
  const lines = res.stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lines.length ? `ripgrep: ${lines.slice(0, 6).join(' ')}` : `ripgrep terminó con el código ${res.code}.`
}

/** ripgrep answered: 0 found, 1 nothing found, 2 with output = some file or folder could not be read. */
export function ripgrepAnswered(res: { code: number; stdout: string }): boolean {
  return res.code === 0 || res.code === 1 || (res.code === 2 && res.stdout !== '')
}

/**
 * The workspace files (relative, with `/`), as `rg --files` lists them with
 * WORKSPACE_FILTERS. `globs` narrows the list (`*.py`). Fails as
 * `{ ok: false }` when rg cannot run.
 */
export async function listFiles(
  root: string,
  signal: AbortSignal,
  globs: string[] = []
): Promise<{ ok: true; files: string[] } | { ok: false; error: string }> {
  const args = ['--files', '--no-config', '--no-messages']
  for (const glob of globs) args.push('--glob', glob)
  // The filters last: with several matching globs the last one wins.
  args.push(...WORKSPACE_FILTERS, '--', '.')
  const res = await runRipgrep({ args, cwd: root, signal })
  if (!ripgrepAnswered(res)) return { ok: false, error: ripgrepFailure(res) }
  return { ok: true, files: res.stdout.split(/\r?\n/).filter(Boolean).map(ripgrepPath) }
}