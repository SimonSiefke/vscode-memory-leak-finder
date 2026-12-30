import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { measureActiveIntervals, measureActiveTimeouts } from '../src/measure.ts'

const options = {
  runtime: 'node',
  runtimePath: process.execPath,
  runtimeArgs: [],
  warmup: 2,
  runs: 3,
  settle: 20,
  resultsDir: '',
  keepSnapshots: false,
  timeout: 30_000,
} as const

const cases = [
  { measure: measureActiveIntervals, key: 'interval', expected: 3 },
  { measure: measureActiveIntervals, key: 'timeout', expected: 0 },
  { measure: measureActiveIntervals, key: 'cleared', expected: 0 },
  { measure: measureActiveTimeouts, key: 'timeout', expected: 3 },
  { measure: measureActiveTimeouts, key: 'fired', expected: 0 },
]

for (const { measure, key, expected } of cases) {
  test(`${measure === measureActiveIntervals ? 'intervals' : 'timeouts'}: ${key} grows by ${expected}`, async () => {
    const path = join(import.meta.dirname, '../scenarios/control-active-timers.ts')
    const result = await measure([{ name: `control-active-timers/${key}`, key, path, runtimes: ['node'] }], options)
    assert.match(result.summary, new RegExp(`\\(delta ${expected}\\)$`))
    assert.equal(result.isLeak, expected > 0)
  })
}
