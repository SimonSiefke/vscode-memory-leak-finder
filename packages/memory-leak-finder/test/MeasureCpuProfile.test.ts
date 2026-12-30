import { expect, test } from '@jest/globals'
import * as MeasureCpuProfile from '../src/parts/MeasureCpuProfile/MeasureCpuProfile.ts'

test('cpu profile measure lifecycle starts and stops the profiler', async () => {
  const calls: unknown[] = []
  const profile = {
    endTime: 3000,
    nodes: [
      {
        callFrame: {
          columnNumber: 1,
          functionName: 'work',
          lineNumber: 2,
          url: 'file:///work.js',
        },
        id: 1,
      },
    ],
    samples: [1, 1],
    startTime: 0,
    timeDeltas: [1000, 2000],
  }
  const session = {
    dispose() {},
    on() {},
    off() {},
    invoke(method: string, params: unknown) {
      calls.push([method, params])
      if (method === 'Profiler.stop') {
        return Promise.resolve({ profile })
      }
      return Promise.resolve({})
    },
  } as any

  const args = MeasureCpuProfile.create(session) as [any, any]
  const before = await MeasureCpuProfile.start(...args)
  const after = await MeasureCpuProfile.stop(...args)
  await MeasureCpuProfile.releaseResources(...args)
  const result = await MeasureCpuProfile.compare(before, after)

  expect(before.metrics.sampleCount).toBe(0)
  expect(after.profile).toBe(profile)
  expect(after.scriptMap).toEqual({})
  expect(result.isLeak).toBe(false)
  expect(result.metrics.totalTimeMs).toBe(3)
  expect(result.sourceSelfTime).toEqual({ 'file:///work.js': 3 })
  expect(result.rows).toEqual([{ durationMs: 3, name: 'file:///work.js' }])
  expect(MeasureCpuProfile.summary(result)).toContain('file:///work.js | 3')
  expect(result.topSelfTime[0]).toMatchObject({
    functionName: 'work',
    hitCount: 2,
    selfTimeMs: 3,
  })
  expect(calls).toEqual([
    ['Debugger.enable', undefined],
    ['Profiler.enable', {}],
    ['Profiler.start', {}],
    ['Profiler.stop', {}],
    ['Debugger.disable', undefined],
    ['Profiler.disable', {}],
  ])
})

test('cpu profile measure compares as informational only', async () => {
  const result = await MeasureCpuProfile.compare(
    {
      metrics: {
        nodeCount: 0,
        sampleCount: 0,
        totalTimeMs: 0,
      },
      topSelfTime: [],
      topTotalTime: [],
    },
    {
      nodes: [],
      samples: [],
    },
  )

  expect(result.isLeak).toBe(false)
  expect(MeasureCpuProfile.isLeak()).toBe(false)
  expect(result.metrics.sampleCount).toBe(0)
  expect(MeasureCpuProfile.summary(result)).toContain('sampleCount')
})

test('cpu profile measure has the expected id', () => {
  expect(MeasureCpuProfile.id).toBe('cpuProfile')
})
