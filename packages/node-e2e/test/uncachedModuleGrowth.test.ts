import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureUncachedModuleGrowth } from '../src/measure.ts'

const measure = (file: string, key?: string) =>
  measureUncachedModuleGrowth(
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

test('finds stale module.children entries on a createRequire parent outside the cache', async () => {
  const result = await measure('runtime-matrix', 'module-require-delete-main-children')
  assert.equal(result.isLeak, true)
  const { before, after, delta, growing } = result.uncachedModuleGrowth
  assert.deepEqual([before, after, delta], [2, 5, 3])
  assert.ok(growing[0].filename.endsWith('a.cjs'))
  assert.ok(growing[0].parents[0].endsWith('index.cjs'))
})

test('reusing a cached CommonJS module is clean', async () => {
  const result = await measure('runtime-matrix', 'module-require-cached')
  assert.equal(result.isLeak, false)
})
