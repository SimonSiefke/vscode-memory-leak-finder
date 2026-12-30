import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureAsyncLocalStorageSurvivors } from '../src/measure.ts'
import type { MeasureOptions } from '../src/measure.ts'
import type { ScenarioRef } from '../src/types.ts'

const options: MeasureOptions = {
  runtime: 'node',
  runtimePath: process.execPath,
  runtimeArgs: [],
  warmup: 2,
  runs: 3,
  settle: 1,
  resultsDir: '',
  keepSnapshots: false,
  timeout: 30_000,
}

const fixture = (key: string): ScenarioRef => ({
  name: key,
  key,
  path: join(import.meta.dirname, 'fixtures/asyncLocalStorage.ts'),
  runtimes: ['node'],
})

test('reports only measured stores retained through context snapshots', async () => {
  const name = 'control-async-local-storage'
  const result = await measureAsyncLocalStorageSurvivors(
    [{ name, path: join(import.meta.dirname, '../scenarios', name + '.ts'), runtimes: ['node'] }],
    options,
  )
  assert.equal(result.isLeak, true)
  assert.deepEqual(result.asyncLocalStorageSurvivors, [{ name, survivors: 3, survivingCycles: [1, 2, 3] }])
})

test('attributes surviving cycles to the right scenario and skips unsupported scenarios', async () => {
  const result = await measureAsyncLocalStorageSurvivors(['clean', 'last', 'skipped'].map(fixture), options)
  assert.equal(result.isLeak, true)
  assert.deepEqual(result.skipped, { skipped: 'unsupported' })
  assert.deepEqual(result.asyncLocalStorageSurvivors, [
    { name: 'clean', survivors: 0, survivingCycles: [] },
    { name: 'last', survivors: 1, survivingCycles: [3] },
  ])
})

test('completed asynchronous work releases its stores', async () => {
  const result = await measureAsyncLocalStorageSurvivors([fixture('clean')], options)
  assert.equal(result.isLeak, false)
  assert.ok('asyncLocalStorageSurvivors' in result)
  assert.deepEqual(result.asyncLocalStorageSurvivors, [{ name: 'clean', survivors: 0, survivingCycles: [] }])
})
