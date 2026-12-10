// The orca CLI, for what no host method offers: opening a file at a line and
// column (`orca file open --line --column`) or a plugin's tab. On Windows it
// ships as `resources\bin\orca.exe` plus an `orca.cmd` wrapper; the .exe is
// started directly (no cmd.exe in between), the .cmd (older installs) through
// processExecutor's cmd.exe fallback. Handlers use `orcaCli()`; tests swap it
// with setOrcaCliRunner and never start Orca.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { processExecutor } from './process.ts'
import type { ProcessResult } from './process.ts'

export type Runner = (file: string, args: string[], options: { signal?: AbortSignal }) => Promise<ProcessResult>

/**
 * Where the orca CLI may live on Windows: the app's `resources\\bin` folder,
 * which need not be on the worker's PATH. `orca.exe` first (orca.cmd only
 * forwards to it, after starting cmd.exe), then `orca.cmd`.
 */
export function orcaCliCandidates(
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  execPath: string = process.execPath
): string[] {
  if (platform !== 'win32') return ['orca']
  const folders: string[] = []
  if (env.LOCALAPPDATA) folders.push(join(env.LOCALAPPDATA, 'Programs', 'orca', 'resources', 'bin'))
  folders.push(join(dirname(execPath), 'resources', 'bin'))
  return [...folders.flatMap((f) => [join(f, 'orca.exe'), join(f, 'orca.cmd')]), 'orca']
}

/** The first candidate that exists on disk, or the bare `orca` name for PATH lookup. */
export function pickOrcaCli(candidates: string[], exists: (p: string) => boolean = existsSync): string {
  return candidates.find((c) => c !== 'orca' && exists(c)) ?? 'orca'
}

/**
 * Runs the orca CLI. An .exe starts directly; spawn cannot start `orca.cmd`
 * (ENOENT/EINVAL), so processExecutor falls back to cmd.exe for it.
 */
export function orcaCliRunner(cli: string = pickOrcaCli(orcaCliCandidates())): Runner {
  const exec = processExecutor(cli)
  return (_file, args, { signal }) =>
    exec({ args, input: '', cwd: process.cwd(), signal: signal ?? new AbortController().signal })
}

let current: Runner | null = null

/** The runner handlers use: the test's when one is set, else the real CLI (looked up once). */
export function orcaCli(): Runner {
  return (current ??= orcaCliRunner())
}

/** Replaces the runner; returns a function that puts the previous one back. */
export function setOrcaCliRunner(run: Runner): () => void {
  const previous = current
  current = run
  return () => {
    current = previous
  }
}
