import { NodeForkedProcessRpcParent } from '@lvce-editor/rpc'
import type { Dynamic } from '../Types/Types.ts'
import * as WindowsSpecificMeasuresWorkerPath from '../WindowsSpecificMeasuresWorkerPath/WindowsSpecificMeasuresWorkerPath.ts'

export interface WindowsSpecificMeasuresWorker {
  readonly invoke: (method: string, ...params: readonly Dynamic[]) => Promise<Dynamic>
  readonly [Symbol.asyncDispose]: () => Promise<void>
}

export const launchWindowsSpecificMeasuresWorker = async (): Promise<WindowsSpecificMeasuresWorker> => {
  const rpc = await NodeForkedProcessRpcParent.create({
    commandMap: {},
    path: WindowsSpecificMeasuresWorkerPath.windowsSpecificMeasuresWorkerPath,
    stdio: 'inherit',
  })
  return {
    invoke(method, ...params) {
      return rpc.invoke(method, ...params)
    },
    async [Symbol.asyncDispose]() {
      await rpc.dispose()
    },
  }
}

/**
 * Returns a handle that only forks the worker on the first invoke, so that
 * measures can be created synchronously without paying for the worker until
 * they actually run.
 */
export const createLazyWindowsSpecificMeasuresWorker = (): WindowsSpecificMeasuresWorker => {
  let workerPromise: Promise<WindowsSpecificMeasuresWorker> | undefined
  return {
    async invoke(method, ...params) {
      workerPromise ||= launchWindowsSpecificMeasuresWorker()
      const worker = await workerPromise
      return worker.invoke(method, ...params)
    },
    async [Symbol.asyncDispose]() {
      const pending = workerPromise
      workerPromise = undefined
      if (!pending) {
        return
      }
      const worker = await pending.catch(() => undefined)
      await worker?.[Symbol.asyncDispose]()
    },
  }
}
