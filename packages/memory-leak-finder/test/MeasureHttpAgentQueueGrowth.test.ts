import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureHttpAgentQueueGrowth
test('resolves http-agent-queue-growth through the public registry', () => {
  expect(getMeasure({ Measures }, 'http-agent-queue-growth')).toBe(measure)
})

test('separates destroyed requests from queued work and omits agent keys', () => {
  const requests = { 'private-key': [{ destroyed: true }, { destroyed: false }], empty: [] }
  const stats = measure.sample.call([{ requests }, { requests: { other: [{ destroyed: true }] } }, { requests: {} }] as any)
  expect(stats).toEqual({ agents: 2, queues: 2, queued: 3, destroyed: 2, largestQueue: 2 })
  expect(measure.isLeak(measure.compare(stats, stats))).toBe(false)
  expect(measure.summary(measure.compare(measure.sample.call([]), stats))).not.toContain('private-key')
})
