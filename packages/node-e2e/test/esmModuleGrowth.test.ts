import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureEsmModuleGrowth } from '../src/measure.ts'

const measure = (file: string, key?: string) =>
  measureEsmModuleGrowth(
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

test('counts distinct modules while grouping query strings and fragments by file', async () => {
  const result = await measure('control-esm-module-growth')
  assert.equal(result.isLeak, true)
  const { delta, growing } = result.esmModuleGrowth
  assert.equal(delta, 3)
  assert.equal(growing.length, 1)
  assert.match(growing[0].url, /\/reload\.mjs$/)
  assert.deepEqual([growing[0].before, growing[0].after], [2, 5])
})

test('repeated imports of the same URL are clean', async () => {
  const result = await measure('runtime-matrix', 'module-import-cached')
  assert.equal(result.isLeak, false)
})
