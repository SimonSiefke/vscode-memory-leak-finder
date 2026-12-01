import {
  createLazyWindowsSpecificMeasuresWorker,
  launchWindowsSpecificMeasuresWorker,
  type WindowsSpecificMeasuresWorker,
} from '../LaunchWindowsSpecificMeasuresWorker/LaunchWindowsSpecificMeasuresWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Dynamic } from '../Types/Types.ts'

// Handle-count querying and diffing live in the windows-specific-measures
// worker, which is only forked when this measure actually runs.

interface State {
  readonly rootPid: number
  readonly worker: WindowsSpecificMeasuresWorker
}

export const id = MeasureId.WindowsHandles
export const targets: readonly Dynamic[] = []

export const create = ({ pid }: { pid: number }) => {
  if (process.platform !== 'win32') {
    throw new Error('Windows handles measure is only supported on Windows')
  }
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`Invalid root process id: ${pid}`)
  }
  return [{ rootPid: pid, worker: createLazyWindowsSpecificMeasuresWorker() } satisfies State]
}

const capture = (state: State): Promise<Dynamic> => state.worker.invoke('WindowsHandles.capture', { rootPid: state.rootPid })

export const start = capture
export const stop = capture

export const releaseResources = async (state: State): Promise<void> => {
  await state.worker[Symbol.asyncDispose]()
}

export const compare = async (before: Dynamic, after: Dynamic): Promise<Dynamic> => {
  // releaseResources runs before compare, so compare uses its own short-lived worker.
  await using worker = await launchWindowsSpecificMeasuresWorker()
  return worker.invoke('WindowsHandles.compare', before, after)
}

export const isLeak = (result: Dynamic): boolean => result?.isLeak === true

export const summary = (result: Dynamic): string => {
  const details = (result.topGrowth || [])
    .slice(0, 5)
    .map((process: Dynamic) => `${process.name} (PID ${process.pid}) +${process.deltaHandles}`)
    .join(', ')
  return `Windows handle growth: ${result.deltaHandles}${details ? `; top processes: ${details}` : ''}`
}
