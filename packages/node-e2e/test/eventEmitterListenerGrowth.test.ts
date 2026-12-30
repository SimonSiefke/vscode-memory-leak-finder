import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureEmitterListeners } from '../src/measure.ts'

const measure = (name: string) =>
  measureEmitterListeners([{ name, path: join(import.meta.dirname, '../scenarios', name + '.ts'), runtimes: ['node'] }], {
    runtime: 'node',
    runtimePath: process.execPath,
    runtimeArgs: [],
    warmup: 2,
    runs: 3,
    settle: 1,
    resultsDir: '',
    keepSnapshots: false,
    timeout: 30_000,
  })

test('reports repeated registrations of the same callback and the registration location', async () => {
  const result = await measure('control-event-emitter-listener')
  assert.equal(result.isLeak, true)
  const row = result.eventEmitterListenerGrowth.find((row) => row.event === 'value')
  assert.ok(row)
  assert.deepEqual([row.before, row.after, row.delta], [2, 5, 3])
  assert.match(row.registrationSites[0], /control-event-emitter-listener\.ts/)
})

test('finished waits release their listeners', async () => {
  const result = await measure('events-on-once-signal')
  assert.equal(result.isLeak, false)
  assert.ok('eventEmitterListenerGrowth' in result)
  assert.deepEqual(result.eventEmitterListenerGrowth, [])
})
