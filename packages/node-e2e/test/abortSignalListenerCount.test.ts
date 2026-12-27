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

test('counts abort listeners added to one existing signal', async () => {
  const name = 'control-abort-signal-listener'
  const result = await measureAbortListeners(
    [{ name, path: join(import.meta.dirname, '../scenarios', name + '.ts'), runtimes: ['node'] }],
    options,
  )
  assert.equal(result.isLeak, true)
  assert.ok('abortSignalListenerCount' in result)
  assert.equal(result.abortSignalListenerCount.delta, options.runs)
})

test('ignores listeners removed after an operation', async () => {
  const name = 'events-on-once-signal'
  const result = await measureAbortListeners(
    [{ name, path: join(import.meta.dirname, '../scenarios', name + '.ts'), runtimes: ['node'] }],
    options,
  )
  assert.equal(result.isLeak, false)
  assert.ok('abortSignalListenerCount' in result)
  assert.equal(result.abortSignalListenerCount.delta, 0)
})
