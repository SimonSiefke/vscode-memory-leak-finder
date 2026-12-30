import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureHttpAgentQueueGrowth } from '../src/measure.ts'

const measure = (file: string, key?: string) =>
  measureHttpAgentQueueGrowth(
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

test('queued requests survive destroy while the only socket is busy', async () => {
  const result = await measure('pending-operations-matrix', 'http-agent-max-sockets-destroy')
  assert.equal(result.isLeak, true)
  const { before, after, delta } = result.httpAgentQueueGrowth
  assert.equal(delta, 3)
  assert.equal(before.destroyed, 2)
  assert.equal(after.destroyed, 5)
  assert.equal(after.largestQueue, 5)
})
test('connection errors without a backlog are clean', async () => {
  assert.equal((await measure('pending-operations-matrix', 'http-agent-create-connection-error')).isLeak, false)
})
