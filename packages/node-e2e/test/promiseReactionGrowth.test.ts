import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measurePromiseReactionGrowth } from '../src/measure.ts'

const measure = (file: string, key?: string) =>
  measurePromiseReactionGrowth(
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

test('a shared loser of repeated Promise.race calls retains one new reaction per cycle', async () => {
  const result = await measure('control-promise-reaction-growth')
  assert.equal(result.isLeak, true)
  const { before, after, delta } = result.promiseReactionGrowth
  assert.equal(delta, 3)
  assert.equal(after.largestChain, 5)
  assert.equal(after.promises, before.promises)
})
test('unreachable losing promises are collected', async () => {
  assert.equal((await measure('async-matrix', 'promise-race-never')).isLeak, false)
})
