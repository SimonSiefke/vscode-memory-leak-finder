import {
  createLazyWindowsSpecificMeasuresWorker,
  launchWindowsSpecificMeasuresWorker,
  type WindowsSpecificMeasuresWorker,
} from '../LaunchWindowsSpecificMeasuresWorker/LaunchWindowsSpecificMeasuresWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Dynamic } from '../Types/Types.ts'

// PoolMon spawning, parsing and diffing live in the windows-specific-measures
// worker, which is only forked when this measure actually runs.

interface State {
  readonly rootPid: number | null
  readonly worker: WindowsSpecificMeasuresWorker
  poolmonState?: Dynamic
}

const getPoolmonState = async (state: State): Promise<Dynamic> => {
  state.poolmonState ||= await state.worker.invoke('Poolmon.createState', state.rootPid)
  return state.poolmonState
}

const formatBytes = (bytes: number): string => {
  const sign = bytes < 0 ? '-' : ''
  let value = Math.abs(bytes)
  for (const unit of ['B', 'KiB', 'MiB', 'GiB']) {
    if (value < 1024 || unit === 'GiB') {
      return `${sign}${value.toFixed(value < 10 && unit !== 'B' ? 1 : 0)} ${unit}`
    }
    value /= 1024
  }
  return `${sign}${value} GiB`
}

export const id = MeasureId.Poolmon
export const targets: readonly Dynamic[] = []

export const create = ({ pid }: { readonly pid?: number } = {}) => {
  if (process.platform !== 'win32') {
    throw new Error('PoolMon measure is only supported on Windows')
  }
  return [{ rootPid: pid ?? null, worker: createLazyWindowsSpecificMeasuresWorker() } satisfies State]
}

export const start = async (state: State): Promise<Dynamic> => {
  return state.worker.invoke('Poolmon.capture', await getPoolmonState(state))
}

export const stop = async (state: State): Promise<Dynamic> => {
  return state.worker.invoke('Poolmon.captureWithIdleSnapshots', await getPoolmonState(state))
}

export const releaseResources = async (state: State): Promise<void> => {
  await state.worker[Symbol.asyncDispose]()
}

export const compare = async (before: Dynamic, after: Dynamic): Promise<Dynamic> => {
  // releaseResources runs before compare, so compare uses its own short-lived worker.
  await using worker = await launchWindowsSpecificMeasuresWorker()
  return worker.invoke('Poolmon.compare', before, after)
}

export const isLeak = (result: Dynamic): boolean => result?.isLeak === true

export const summary = (result: Dynamic): string => {
  const topGrowth = result.topGrowth || []
  const tags = topGrowth
    .slice(0, 5)
    .map((row: Dynamic) => `${row.tag.trim()} ${formatBytes(row.deltaBytes)}${row.mappedDriver ? ` (${row.mappedDriver})` : ''}`)
    .join(', ')
  const process = result.processMemoryGrowth?.[0]
  const processText = process ? `; top process growth ${process.imageName} (PID ${process.pid}) +${process.deltaMemoryKb} KiB` : ''
  return `PoolMon pool growth: ${formatBytes(result.pool.deltaBytes)}${tags ? `; top tags: ${tags}` : ''}${processText}`
}
