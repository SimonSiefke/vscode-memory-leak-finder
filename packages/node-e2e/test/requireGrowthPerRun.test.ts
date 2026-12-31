import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureAbortListeners } from '../src/measure.ts'

const options = {
  runtime: 'node',
  runtimePath: process.execPath,
  runtimeArgs: [],
  warmup: 2,
  runs: 3,
  settle: 1,
  resultsDir: '',
  keepSnapshots: false,
  timeout: 30_000,
} as const

const ref = (name: string, path: string) => [{ name, path: join(import.meta.dirname, path), runtimes: ['node' as const] }]

test('growth in every run is always reported', async () => {
  const refs = ref('control-abort-signal-listener', '../scenarios/control-abort-signal-listener.ts')
  assert.equal((await measureAbortListeners(refs, { ...options, requireGrowthPerRun: true })).isLeak, true)
})

test('growth in a single run is only reported by default', async () => {
  const refs = ref('abort-listener-once', 'fixtures/abortListenerOnce.ts')
  assert.equal((await measureAbortListeners(refs, options)).isLeak, true)
  assert.equal((await measureAbortListeners(refs, { ...options, requireGrowthPerRun: true })).isLeak, false)
})
