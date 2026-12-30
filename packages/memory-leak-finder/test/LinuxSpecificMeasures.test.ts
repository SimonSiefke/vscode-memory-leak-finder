import { expect, test } from '@jest/globals'
import * as GetMeasure from '../src/parts/GetMeasure/GetMeasure.ts'
import * as LoadMemoryLeakFinder from '../src/parts/LoadMemoryLeakFinder/LoadMemoryLeakFinder.ts'
import * as MeasureLinuxProcessMemory from '../src/parts/MeasureLinuxProcessMemory/MeasureLinuxProcessMemory.ts'

const cases = [
  ['cpu-performance-counters', 'cpuPerformanceCounters', 'MeasureCpuPerformanceCounters'],
  ['cpu-performance-counters-from-start', 'cpuPerformanceCountersFromStart', 'MeasureCpuPerformanceCountersFromStart'],
  ['linux-allocinfo', 'linuxAllocinfo', 'MeasureLinuxAllocinfo'],
  ['linux-allocation-stacks', 'linuxAllocationStacks', 'MeasureLinuxAllocationStacks'],
  ['linux-cgroup-memory', 'linuxCgroupMemory', 'MeasureLinuxCgroupMemory'],
  ['linux-process-io', 'linuxProcessIo', 'MeasureLinuxProcessIo'],
  ['linux-process-limits', 'linuxProcessLimits', 'MeasureLinuxProcessLimits'],
  ['linux-kmemleak', 'linuxKmemleak', 'MeasureLinuxKmemleak'],
  ['linux-process-memory', 'linuxProcessMemory', 'MeasureLinuxProcessMemory'],
  ['linux-slab-memory', 'linuxSlabMemory', 'MeasureLinuxSlabMemory'],
  ['peak-memory-high-water', 'peakMemoryHighWater', 'MeasurePeakMemoryHighWater'],
] as const

test.each(cases)('%s resolves through measure lookup', (name, id, exportName) => {
  const MemoryLeakFinder = LoadMemoryLeakFinder.loadMemoryLeakFinder()
  const measure = GetMeasure.getMeasure(MemoryLeakFinder, name)
  expect(measure).toBe(MemoryLeakFinder.Measures[exportName])
  expect(measure.id).toBe(id)
})

test('creating and releasing a measure that never started does not fork the worker', async () => {
  const [state] = MeasureLinuxProcessMemory.create({ pid: 1 })
  await MeasureLinuxProcessMemory.releaseResources(state)
  await MeasureLinuxProcessMemory.releaseResources(state)
  expect(state.worker).toBeUndefined()
  await expect(MeasureLinuxProcessMemory.start(state)).rejects.toThrow('already released')
})

test('runs a measure through the worker and evaluates the result there', async () => {
  if (process.platform !== 'linux') {
    return
  }
  const [state] = MeasureLinuxProcessMemory.create({ pid: process.pid })
  let before
  let after
  try {
    before = await MeasureLinuxProcessMemory.start(state)
    after = await MeasureLinuxProcessMemory.stop(state)
  } finally {
    await MeasureLinuxProcessMemory.releaseResources(state)
  }
  const result = await MeasureLinuxProcessMemory.compare(before, after, {}, state)
  expect(result.rows.some((row: { pid: number }) => row.pid === process.pid)).toBe(true)
  expect(MeasureLinuxProcessMemory.isLeak(result)).toBe(result.suspectedLeak)
  expect(MeasureLinuxProcessMemory.summary(result)).toContain('Linux process-tree PSS growth')
}, 30_000)
