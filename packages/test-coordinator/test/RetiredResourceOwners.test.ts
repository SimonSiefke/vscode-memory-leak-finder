import { expect, test } from '@jest/globals'
import { testWorkerRunTests } from '../src/parts/TestWorkerRunTests/TestWorkerRunTests.ts'

test('retirement metadata is isolated by scenario and warmup and tagged by measured run', async () => {
  const values = [['warmup.json'], ['a.json', 'b.json'], undefined, ['c.json']]
  const rpc = { invoke: async () => values.shift() }
  const run = (runs: number) => testWorkerRunTests(rpc, 1, '/scenario.ts', true, 2, 'linux', runs)
  await run(1)
  await expect(run(3)).resolves.toEqual({
    retiredResources: [
      { id: 'a.json', run: 1 },
      { id: 'b.json', run: 1 },
      { id: 'c.json', run: 3 },
    ],
    testRunResults: [],
  })
  await expect(run(1)).resolves.toEqual({ retiredResources: [], testRunResults: [] })
})

test('performance scenario results of every measured run are returned', async () => {
  const values = [{ performanceScenario: { latencyMs: 1 } }, { performanceScenario: { latencyMs: 2 } }]
  const rpc = { invoke: async () => values.shift() }
  await expect(testWorkerRunTests(rpc, 1, '/scenario.ts', true, 2, 'linux', 2)).resolves.toEqual({
    retiredResources: [],
    testRunResults: [{ performanceScenario: { latencyMs: 1 } }, { performanceScenario: { latencyMs: 2 } }],
  })
})
