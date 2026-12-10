// The ripgrep the plugin ships: `bin/rg.exe` (Windows x64, ripgrep 15 with
// PCRE2, licenses in `bin/licenses/`). Elsewhere, the `rg` on the PATH. It is a
// real .exe, so processExecutor starts it directly (no cmd.exe).
import { fileURLToPath } from 'node:url'
import { processExecutor } from './process.ts'
import type { ProcessResult } from './process.ts'

/** Absolute path of the bundled rg.exe. */
export const BUNDLED_RIPGREP = fileURLToPath(new URL('../bin/rg.exe', import.meta.url))

/** The ripgrep to run on this platform. */
export function ripgrepCommand(platform: string = process.platform): string {
  return platform === 'win32' ? BUNDLED_RIPGREP : 'rg'
}

export type RipgrepRun = {
  args: string[]
  cwd: string
  signal: AbortSignal
  /** Each piece of stdout as it arrives. */
  onStdout?: (chunk: string) => void
}

/** Runs ripgrep; resolves with its exit code and output, never rejects. */
export function runRipgrep(run: RipgrepRun): Promise<ProcessResult> {
  return processExecutor(ripgrepCommand())({ ...run, input: '' })
}
