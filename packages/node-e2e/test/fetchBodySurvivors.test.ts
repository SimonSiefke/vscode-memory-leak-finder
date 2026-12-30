import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureFetchBodySurvivors } from '../src/measure.ts'

const measure = (file: string, key?: string) =>
  measureFetchBodySurvivors(
    [
      {
        name: key ? file + '/' + key : file,
        path: join(import.meta.dirname, '../scenarios', file + '.ts'),
        runtimes: ['node'],
        ...(key && { key }),
      },
    ],
    {
      runtime: 'node',
      runtimePath: process.execPath,
      runtimeArgs: [],
      warmup: 2,
      runs: 3,
      settle: 1,
      resultsDir: '',
      keepSnapshots: false,
      timeout: 30_000,
    },
  )

test('retained unread fetch bodies grow once per cycle', async () => {
  const result = await measure('control-fetch-body-survivors')
  assert.equal(result.isLeak, true)
  assert.equal(result.fetchBodySurvivors.delta, 3)
  assert.equal(result.fetchBodySurvivors.after.locked, 0)
})
test('cancelled bodies are clean', async () => {
  assert.equal((await measure('long-lived-signal-matrix', 'fetch-cancel-body')).isLeak, false)
})
