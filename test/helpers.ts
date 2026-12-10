// Shared test helpers: real git repos in temp folders, linked worktrees, and a
// worker mounted against a mock Orca host whose focused workspace points at one
// of those folders. Not a *.test.ts file, so `orca plugin test` only runs it
// through the tests that import it.
import { mockHost, mountWorker } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as main from '../src/worker.ts'

const temps: string[] = []

/** Temp folder whose name has spaces, accents and ñ on purpose. */
export function tempDir(label = 'repo'): string {
  const dir = mkdtempSync(join(tmpdir(), `orca búsqueda ñandú ${label} `))
  temps.push(dir)
  return dir
}

/** Removes every folder created by tempDir. Call from afterEach. */
export function cleanupTemps(): void {
  while (temps.length) {
    rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

function gitIn(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
}

export type Repo = {
  dir: string
  git: (...args: string[]) => string
  write: (rel: string, text: string) => void
  remove: (rel: string) => void
  commitAll: (message?: string) => void
}

function repoAt(dir: string): Repo {
  return {
    dir,
    git: (...args) => gitIn(dir, args),
    write: (rel, text) => {
      const abs = join(dir, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, text)
    },
    remove: (rel) => unlinkSync(join(dir, rel)),
    commitAll: (message = 'commit') => {
      gitIn(dir, ['add', '-A'])
      gitIn(dir, ['commit', '-q', '--allow-empty', '-m', message])
    }
  }
}

/** A plain folder (no git) with `files` written in it: a folder workspace. */
export function makeFolder(files: Record<string, string> = {}): Repo {
  const repo = repoAt(tempDir('carpeta'))
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text)
  return repo
}

/** New repo on `main` with one initial commit. `files` are committed in it. */
export function makeRepo(files: Record<string, string> = { 'README.md': 'hola\n' }): Repo {
  const dir = tempDir('repo')
  gitIn(dir, ['init', '-q', '-b', 'main'])
  gitIn(dir, ['config', 'user.name', 'Test'])
  gitIn(dir, ['config', 'user.email', 'test@example.com'])
  gitIn(dir, ['config', 'core.autocrlf', 'false'])
  gitIn(dir, ['config', 'commit.gpgsign', 'false'])
  const repo = repoAt(dir)
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text)
  repo.commitAll('initial')
  return repo
}

/** Linked worktree of `repo` on a new branch. */
export function makeWorktree(repo: Repo, branch = 'feature'): Repo {
  const dir = join(tempDir('wt'), 'worktree')
  repo.git('worktree', 'add', '-q', '-b', branch, dir)
  return repoAt(dir)
}

export type WorkspaceRow = {
  id: string
  path: string
  kind?: 'worktree' | 'folder'
  name?: string
  branch?: string | null
  hostId?: string | null
}

/**
 * Worker mounted on a mock host. `focused` is the workspace Orca reports as
 * focused (null = nothing focused); `workspaces` is what workspace.list returns.
 */
export async function mountWithWorkspaces(
  workspaces: WorkspaceRow[],
  focused: string | null = workspaces[0]?.id ?? null,
  options: { settings?: Record<string, any>; storage?: Record<string, any>; results?: Record<string, unknown> } = {}
) {
  const host = mockHost({
    results: {
      'workspace.readContext': focused === null
        ? null
        : { workspaceId: focused, branch: 'main', displayName: 'repo', terminals: [] },
      'workspace.list': {
        workspaces: workspaces.map((w) => ({
          kind: 'worktree',
          name: w.id,
          branch: 'main',
          hostId: 'local',
          ...w
        })),
        truncated: false
      },
      ...options.results
    },
    settings: options.settings ?? {},
    storage: options.storage ?? {}
  })
  const worker = await mountWorker(main, { host })
  return { host, worker }
}

/** Worker whose focused workspace is `dir`. */
export function mountOn(dir: string, options: Parameters<typeof mountWithWorkspaces>[2] = {}) {
  return mountWithWorkspaces([{ id: 'ws-1', path: dir }], 'ws-1', options)
}
