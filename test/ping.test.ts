// The worker seam of the minimal plugin: one handler that resolves the focused
// workspace, exercising workspace resolution, the failure path and test helpers.
import { afterEach, assert, test } from 'orca/testing'
import { cleanupTemps, makeFolder, makeRepo, makeWorktree, mountOn, mountWithWorkspaces, tempDir } from './helpers.ts'

afterEach(cleanupTemps)

test('ping answers with the focused workspace folder, spaces and ñ included', async () => {
  const repo = makeRepo({ 'ñandú/a b.txt': 'x\n' })
  const { worker, host } = await mountOn(repo.dir)
  try {
    const res: any = await worker.request('ping')
    assert.equal(res.ok, true)
    assert.equal(res.workspace.path, repo.dir)
    assert.deepEqual(host.callsOf('workspace.list').length, 1)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('ping works in a linked worktree and in a folder that is not a git repo', async () => {
  const repo = makeRepo()
  const wt = makeWorktree(repo)
  const folder = makeFolder({ 'a.txt': 'x\n' })
  for (const dir of [wt.dir, folder.dir]) {
    const { worker } = await mountOn(dir)
    try {
      const res: any = await worker.request('ping')
      assert.equal(res.workspace.path, dir)
    } finally {
      await worker.deactivate()
    }
  }
})

test('ping tells there is no focused workspace instead of failing', async () => {
  const { worker } = await mountWithWorkspaces([{ id: 'ws-1', path: tempDir() }], null)
  try {
    const res: any = await worker.request('ping')
    assert.equal(res.ok, false)
    assert.match(res.error, /ningún workspace/)
  } finally {
    await worker.deactivate()
  }
})

test('a remote workspace (SSH host) is refused with a notice', async () => {
  const { worker } = await mountWithWorkspaces([{ id: 'ws-1', path: '/srv/app', hostId: 'ssh-1' }])
  try {
    const res: any = await worker.request('ping')
    assert.equal(res.ok, false)
    assert.match(res.error, /remoto/)
  } finally {
    await worker.deactivate()
  }
})

test('a WSL workspace path is refused with a notice', async () => {
  for (const path of ['\\\\wsl.localhost\\Ubuntu\\home\\a', '\\\\wsl$\\Ubuntu\\home\\a', '//wsl.localhost/Ubuntu/home/a']) {
    const { worker } = await mountWithWorkspaces([{ id: 'ws-1', path }])
    try {
      const res: any = await worker.request('ping')
      assert.equal(res.ok, false, path)
      assert.match(res.error, /remoto/)
    } finally {
      await worker.deactivate()
    }
  }
})

test('the worker keeps answering after a failed request', async () => {
  const { worker } = await mountWithWorkspaces([{ id: 'ws-1', path: '/srv/app', hostId: 'ssh-1' }])
  try {
    await worker.request('ping')
    const again: any = await worker.request('ping')
    assert.equal(again.ok, false)
  } finally {
    await worker.deactivate()
  }
})
