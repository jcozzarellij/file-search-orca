import { assert, test } from 'orca/testing'
import type { SearchInput, SearchResult } from './protocol.ts'
import { createLiveSearch } from './live-search.ts'
import type { ListState } from './results.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const found = (n: number): SearchResult => ({ ok: true, matches: [], files: n, total: n, truncated: false })

/** A live search whose runs are recorded and answered by `answer`. */
function harness(answer: (input: SearchInput, signal: AbortSignal) => Promise<SearchResult> = async () => found(1)) {
  const runs: { input: SearchInput; signal: AbortSignal }[] = []
  const states: ListState[] = []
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

test('the input carries the modes and the máscara set so far', async () => {
  const { live, runs } = harness()
  live.set({ caseSensitive: true, mask: ['*.py'] })
  live.set({ query: 'Profesor' })
  await wait(40)
  assert.deepEqual(runs[0].input, { query: 'Profesor', caseSensitive: true, wholeWord: false, regex: false, mask: ['*.py'] })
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
  const last = states[states.length - 1]
  assert.equal(last.kind, 'done')
  assert.equal(last.kind === 'done' && last.result.ok && last.result.total, 2)
  assert.equal(states.filter((s) => s.kind === 'done').length, 1)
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
  assert.deepEqual(states[states.length - 1], { kind: 'done', result: { ok: false, error: 'El worker no respondió' } })
})
