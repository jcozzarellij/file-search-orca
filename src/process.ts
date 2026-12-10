// Starts external programs for the worker: the orca CLI (src/orca-cli.ts) and
// ripgrep (src/ripgrep.ts). This is the only file that may import child_process
// (`npm run check:spawn`). On Windows a CLI may ship as a .cmd that spawn
// cannot start (ENOENT/EINVAL), so processExecutor falls back to cmd.exe.
import { execFile, spawn } from 'node:child_process'

export type ProcessResult = {
  code: number
  stdout: string
  stderr: string
  /** Only with `{ viaShell: false }`: the program does not exist (or cannot be started). */
  notFound?: boolean
}

/** Environment of every child process: the worker's own, and nothing ever prompts for a credential. */
export function childEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0' }
}

export type ProcessRun = {
  /** Arguments after the command, e.g. ['plugin', 'list', '--json']. */
  args: string[]
  /** Written to stdin, then stdin is closed. */
  input: string
  cwd: string
  /** Aborting it terminates the process (and its children). */
  signal: AbortSignal
  /** Called with each piece of stdout as it arrives (ripgrep's JSON stream), besides collecting it. */
  onStdout?: (chunk: string) => void
}

/** Resolves with the exit code and output; never rejects. */
export type ProcessExecutor = (run: ProcessRun) => Promise<ProcessResult>

/**
 * Kills `pid` and every process it started (cmd.exe -> the tool on Windows).
 * Only for the cmd.exe fallback: taskkill itself takes ~300 ms to start.
 */
function killTree(pid: number): void {
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }, () => undefined)
  } else {
    try {
      process.kill(pid, 'SIGTERM')
    } catch { /* already gone */ }
  }
}

/** cmd.exe quoting for one argument (only used for the .cmd fallback). */
function cmdQuote(arg: string): string {
  return /^[\w.\-=:/\\]+$/.test(arg) ? arg : `"${arg.replace(/"/g, '""')}"`
}

/** The direct spawn failed in a way cmd.exe can fix: not found as .exe, or a .cmd file. */
const needsShell = (err: NodeJS.ErrnoException) => err.code === 'ENOENT' || err.code === 'EINVAL'

/** iaShell: cmd.exe running a .cmd, whose tool is a child that only taskkill /T reaches. */
type SpawnSpec = { file: string; args: string[]; viaShell?: boolean }

function spawnOnce(spec: SpawnSpec, run: ProcessRun): Promise<ProcessResult & { notFound?: boolean }> {
  return new Promise((resolve) => {
    if (run.signal.aborted) return resolve({ code: -1, stdout: '', stderr: 'cancelled' })
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(spec.file, spec.args, {
        cwd: run.cwd,
        env: childEnv(),
        windowsHide: true,
        windowsVerbatimArguments: spec.viaShell,
        stdio: ['pipe', 'pipe', 'pipe']
      })
    } catch (err) {
      // Node refuses to spawn .cmd/.bat files directly (EINVAL).
      const e = err as NodeJS.ErrnoException
      return resolve({ code: -1, stdout: '', stderr: e.message, notFound: needsShell(e) })
    }
    let stdout = ''
    let stderr = ''
    let settled = false
    const done = (r: ProcessResult & { notFound?: boolean }) => {
      if (settled) return
      settled = true
      run.signal.removeEventListener('abort', onAbort)
      resolve(r)
    }
    // A program started directly (rg.exe, orca.exe) starts no children of its
    // own that matter: terminating it ends the run at once (ripgrep at the
    // limit, ~20 ms instead of ~330 ms through taskkill).
    const onAbort = () => {
      if (!spec.viaShell) child.kill()
      else if (child.pid !== undefined) killTree(child.pid)
    }
    run.signal.addEventListener('abort', onAbort, { once: true })
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      stdout += d
      run.onStdout?.(d)
    })
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d))
    child.on('error', (err: NodeJS.ErrnoException) => {
      done({ code: -1, stdout, stderr: stderr || err.message, notFound: needsShell(err) })
    })
    child.on('close', (code) => done({ code: code ?? -1, stdout, stderr }))
    // A process that exits before reading stdin must not crash the worker.
    child.stdin!.on('error', () => undefined)
    child.stdin!.end(run.input, 'utf8')
  })
}

/**
 * Executor that runs `command`. On Windows a CLI may only ship as a `.cmd`
 * (orca.cmd), which needs cmd.exe: used when the direct spawn finds no .exe or
 * refuses a .cmd. A real `.exe` (ripgrep) never takes that path.
 */
export function processExecutor(
  command: string,
  prefixArgs: string[] = [],
  options: { viaShell?: boolean } = {}
): ProcessExecutor {
  return async (run) => {
    const direct = await spawnOnce({ file: command, args: [...prefixArgs, ...run.args] }, run)
    // No cmd.exe fallback: cmd.exe would answer "not recognized" with an ordinary exit code.
    if (options.viaShell === false) return direct
    if (!direct.notFound || process.platform !== 'win32') {
      const { notFound: _n, ...res } = direct
      return res
    }
    const line = [command, ...prefixArgs, ...run.args].map(cmdQuote).join(' ')
    const viaShell = await spawnOnce(
      { file: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `"${line}"`], viaShell: true },
      run
    )
    const { notFound: _n, ...res } = viaShell
    return res
  }
}
