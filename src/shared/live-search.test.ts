import { assert, test } from 'orca/testing'
import type { Match, SearchInput, SearchResult } from './protocol.ts'
import { createLiveSearch, type LiveState } from './live-search.ts'
import type { TypeSelection } from './type-filter.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const found = (n: number, truncated = false): SearchResult => ({ ok: true, matches: [], files: n, total: n, truncated })
const m = (path: string): Match => ({ path, line: 1, column: 1, text: 'x', ranges: [[0, 1]] })
const sel = (patch: Partial<TypeSelection> = {}): TypeSelection => ({ types: [], excludeMinified: true, custom: '', ...patch })
const done = (states: LiveState[]) => states.filter((s): s is Extract<LiveState, { kind: 'done' }> => s.kind === 'done')

/** A live search whose runs are recorded and answered by `answer`. */
function harness(answer: (input: SearchInput, signal: AbortSignal) => Promise<SearchResult> = async () => found(1)) {
  const runs: { input: SearchInput; signal: AbortSignal }[] = []
  const states: LiveState[] = []
  const live = createLiveSearch({
    delayMs: 10,
    run: (input, signal) => {
      runs.push({ input, signal })
      return answer(input, signal)
    },
    onState: (s) => states.push(s)
  })
  return { live, runs, states }
}

/** A run that waits until `release(mask, result)` answers it. */
function controlled() {
  const pending: { input: SearchInput; resolve: (r: SearchResult) => void }[] = []
  const answer = (input: SearchInput) => new Promise<SearchResult>((resolve) => pending.push({ input, resolve }))
  const release = (exact: boolean, result: SearchResult) => {
    const i = pending.findIndex((p) => (p.input.mask ?? []).some((g) => !g.startsWith('!')) === exact)
    pending.splice(i, 1)[0].resolve(result)
  }
  return { answer, release, pending }
}

test('typing searches once, after a short wait, with the last consulta', async () => {
  const { live, runs, states } = harness()
  live.set({ query: 'p' })
  live.set({ query: 'pr' })
  live.set({ query: 'pro' })
  assert.equal(runs.length, 0)
  await wait(40)
  assert.deepEqual(runs.map((r) => r.input.query), ['pro'])
  assert.deepEqual(states.map((s) => s.kind), ['searching', 'done'])
})

test('the base search carries the modes and only the negative globs of the selection', async () => {
  const { live, runs } = harness()
  live.set({ caseSensitive: true, selection: sel({ types: ['python'], custom: '*.vue, !tests/*' }) })
  live.set({ query: 'Profesor' })
  await wait(40)
  assert.deepEqual(runs[0].input, { query: 'Profesor', caseSensitive: true, wholeWord: false, regex: false, mask: ['!*.min.*', '!tests/*'] })
})

test('a new consulta cancels the search in progress and its late answer is ignored', async () => {
  let release!: (r: SearchResult) => void
  const { live, runs, states } = harness((input) =>
    input.query === 'lento' ? new Promise((r) => (release = r)) : Promise.resolve(found(2))
  )
  live.set({ query: 'lento' })
  await wait(40)
  live.set({ query: 'rápido' })
  assert.equal(runs[0].signal.aborted, true)
  await wait(40)
  release(found(9))
  await wait(5)
  const finished = done(states)
  assert.equal(finished.length, 1)
  assert.equal(finished[0].base.ok && finished[0].base.total, 2)
})

test('an empty consulta leaves the list empty without searching', async () => {
  const { live, runs, states } = harness()
  live.set({ query: 'aguja' })
  await wait(40)
  live.set({ query: '  ' })
  await wait(40)
  assert.equal(runs.length, 1)
  assert.deepEqual(states[states.length - 1], { kind: 'idle' })
})

test('a request that fails shows its message instead of a list', async () => {
  const { live, states } = harness(async () => {
    throw new Error('El worker no respondió')
  })
  live.set({ query: 'aguja' })
  await wait(40)
  assert.deepEqual(states[states.length - 1], { kind: 'done', base: { ok: false, error: 'El worker no respondió' }, exact: null, exactPending: false })
})

test('checking a type refilters the answered base at once, without searching again', async () => {
  const { live, runs, states } = harness(async () => ({ ok: true, matches: [m('a.py'), m('b.html')], files: 2, total: 2, truncated: false }))
  live.set({ query: 'aguja' })
  await wait(40)
  live.set({ selection: sel({ types: ['python'] }) })
  assert.equal(runs.length, 1)
  const last = states.at(-1)!
  assert.equal(last.kind, 'done')
  assert.equal(last.kind === 'done' && last.exact, null)
  assert.equal(last.kind === 'done' && last.exactPending, false)
})

test('changing excluir minificados or a ! of Personalizada searches again', async () => {
  const { live, runs } = harness()
  live.set({ query: 'aguja' })
  await wait(40)
  live.set({ selection: sel({ excludeMinified: false }) })
  await wait(40)
  live.set({ selection: sel({ excludeMinified: false, custom: '!tests/*' }) })
  await wait(40)
  assert.deepEqual(runs.map((r) => r.input.mask), [['!*.min.*'], null, ['!tests/*']])
})

test('a truncated base with a type checked runs the exact search and shows it when it answers', async () => {
  const c = controlled()
  const { live, runs, states } = harness(c.answer)
  live.set({ query: 'aguja', selection: sel({ types: ['python'] }) })
  await wait(40)
  c.release(false, found(1000, true))
  await wait(5)
  assert.equal(runs.length, 2)
  assert.deepEqual(runs[1].input.mask, ['*.[pP][yY]', '*.[pP][yY][iI]', '!*.min.*'])
  assert.equal(runs[1].input.query, 'aguja')
  const waiting = states.at(-1)!
  assert.equal(waiting.kind === 'done' && waiting.exactPending, true)
  c.release(true, found(30))
  await wait(5)
  const last = states.at(-1)!
  assert.equal(last.kind === 'done' && last.exactPending, false)
  assert.equal(last.kind === 'done' && last.exact?.ok && last.exact.total, 30)
})

test('a complete base never runs the exact search', async () => {
  const { live, runs } = harness(async () => found(5))
  live.set({ query: 'aguja', selection: sel({ types: ['python'] }) })
  await wait(40)
  assert.equal(runs.length, 1)
})

test('a new key cancels both searches, and neither late answer is shown', async () => {
  const c = controlled()
  const { live, runs, states } = harness(c.answer)
  live.set({ query: 'aguja', selection: sel({ types: ['python'] }) })
  await wait(40)
  c.release(false, found(1000, true))
  await wait(5)
  assert.equal(runs.length, 2)
  live.set({ query: 'agujas' })
  assert.equal(runs[1].signal.aborted, true)
  c.release(true, found(7))
  await wait(5)
  await wait(40)
  assert.equal(runs.at(-1)!.input.query, 'agujas')
  assert.equal(done(states).some((s) => s.exact?.ok && s.exact.total === 7), false)
})

test('checking another type while the exact search runs replaces it with a new one', async () => {
  const c = controlled()
  const { live, runs, states } = harness(c.answer)
  live.set({ query: 'aguja', selection: sel({ types: ['python'] }) })
  await wait(40)
  c.release(false, found(1000, true))
  await wait(5)
  live.set({ selection: sel({ types: ['python', 'html'] }) })
  assert.equal(runs[1].signal.aborted, true)
  assert.equal(runs.length, 3)
  assert.equal(runs[2].input.mask?.includes('*.[hH][tT][mM][lL]'), true)
  c.release(true, found(1)) // the cancelled one, late
  await wait(5)
  assert.equal(done(states).some((s) => s.exact?.ok && s.exact.total === 1), false)
  c.release(true, found(2))
  await wait(5)
  const last = states.at(-1)!
  assert.equal(last.kind === 'done' && last.exact?.ok && last.exact.total, 2)
})

test('unchecking every type drops the exact search and shows the base', async () => {
  const c = controlled()
  const { live, runs, states } = harness(c.answer)
  live.set({ query: 'aguja', selection: sel({ types: ['python'] }) })
  await wait(40)
  c.release(false, found(1000, true))
  await wait(5)
  live.set({ selection: sel() })
  assert.equal(runs[1].signal.aborted, true)
  const last = states.at(-1)!
  assert.deepEqual(last.kind === 'done' && [last.exact, last.exactPending], [null, false])
  assert.equal(runs.length, 2)
})

test('dispose cancels both searches', async () => {
  const c = controlled()
  const { live, runs } = harness(c.answer)
  live.set({ query: 'aguja', selection: sel({ types: ['python'] }) })
  await wait(40)
  c.release(false, found(1000, true))
  await wait(5)
  live.dispose()
  assert.equal(runs[1].signal.aborted, true)
})
