// The ripgrep the plugin ships: `bin/rg.exe` (Windows x64, ripgrep 15 with
// PCRE2, licenses in `bin/licenses/`). Elsewhere, the `rg` on the PATH. It is a
// real .exe, so processExecutor starts it directly (no cmd.exe).
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { processExecutor } from './process.ts'
import type { ProcessResult } from './process.ts'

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
