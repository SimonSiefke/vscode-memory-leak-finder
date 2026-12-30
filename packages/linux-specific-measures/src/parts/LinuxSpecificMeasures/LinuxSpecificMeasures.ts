import * as CpuPerformanceCounters from '../MeasureCpuPerformanceCounters/MeasureCpuPerformanceCounters.ts'
import * as CpuPerformanceCountersFromStart from '../MeasureCpuPerformanceCountersFromStart/MeasureCpuPerformanceCountersFromStart.ts'
import * as LinuxAllocinfo from '../MeasureLinuxAllocinfo/MeasureLinuxAllocinfo.ts'
import * as LinuxAllocationStacks from '../MeasureLinuxAllocationStacks/MeasureLinuxAllocationStacks.ts'
import * as LinuxCgroupMemory from '../MeasureLinuxCgroupMemory/MeasureLinuxCgroupMemory.ts'
import * as LinuxProcessIo from '../MeasureLinuxProcessIo/MeasureLinuxProcessIo.ts'
import * as LinuxProcessLimits from '../MeasureLinuxProcessLimits/MeasureLinuxProcessLimits.ts'
import * as LinuxKmemleak from '../MeasureLinuxKmemleak/MeasureLinuxKmemleak.ts'
import * as LinuxProcessMemory from '../MeasureLinuxProcessMemory/MeasureLinuxProcessMemory.ts'
import * as LinuxSlabMemory from '../MeasureLinuxSlabMemory/MeasureLinuxSlabMemory.ts'
import * as PeakMemoryHighWater from '../MeasurePeakMemoryHighWater/MeasurePeakMemoryHighWater.ts'
import type { Dynamic } from '../Types/Types.ts'

export interface LinuxSpecificMeasure {
  readonly create: (options: Dynamic) => readonly Dynamic[]
  readonly start: (...args: readonly Dynamic[]) => Dynamic
  readonly stop: (...args: readonly Dynamic[]) => Dynamic
  readonly releaseResources?: (...args: readonly Dynamic[]) => Dynamic
  readonly compare: (before: Dynamic, after: Dynamic, context?: Dynamic, compareState?: Dynamic) => Dynamic
  readonly getCompareState?: (...args: readonly Dynamic[]) => Dynamic
  readonly isLeak?: (result: Dynamic) => boolean
  readonly summary?: (result: Dynamic) => Dynamic
}

const measures: Readonly<Record<string, LinuxSpecificMeasure>> = {
  CpuPerformanceCounters,
  CpuPerformanceCountersFromStart,
  LinuxAllocinfo,
  LinuxAllocationStacks,
  LinuxCgroupMemory,
  LinuxProcessIo,
  LinuxProcessLimits,
  LinuxKmemleak,
  LinuxProcessMemory,
  LinuxSlabMemory,
  PeakMemoryHighWater,
}

export const getMeasure = (name: string): LinuxSpecificMeasure => {
  const measure = Object.hasOwn(measures, name) ? measures[name] : undefined
  if (!measure) {
    throw new Error(`Unknown linux specific measure: ${name}`)
  }
  return measure
}

export const names = Object.keys(measures)
