import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureFinalizationRegistryHoldings } from '../src/measure.ts'

const measure = (file: string, key?: string) =>
  measureFinalizationRegistryHoldings(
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

test('measures the payload retained by fresh registrations on one target', async () => {
  const result = await measure('control-finalization-registry-holdings')
  assert.equal(result.isLeak, true)
  const report = result.finalizationRegistryHoldings
  assert.equal(report.registrationsDelta, 3)
  assert.ok(report.retainedBytesDelta >= 3 * 2048 * 4)
})

test('unregistered values do not accumulate', async () => {
  const result = await measure('finalization-registry-unregister')
  assert.equal(result.isLeak, false)
})
