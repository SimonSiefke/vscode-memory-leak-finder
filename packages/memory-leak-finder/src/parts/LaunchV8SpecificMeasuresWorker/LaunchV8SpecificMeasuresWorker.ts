import { NodeForkedProcessRpcParent } from '@lvce-editor/rpc'
import type { Dynamic } from '../Types/Types.ts'
import * as V8SpecificMeasuresWorkerPath from '../V8SpecificMeasuresWorkerPath/V8SpecificMeasuresWorkerPath.ts'

// Parsing of V8 data (TurboFan traces, CPU profiles, GC traces, sampling heap profiles)
// lives in the v8-specific-measures worker, which is only forked when such a measure runs.

export interface V8SpecificMeasuresWorker {
  readonly invoke: (method: string, ...params: readonly Dynamic[]) => Promise<Dynamic>
  readonly [Symbol.asyncDispose]: () => Promise<void>
}

export const launchV8SpecificMeasuresWorker = async (): Promise<V8SpecificMeasuresWorker> => {
  const rpc = await NodeForkedProcessRpcParent.create({
    commandMap: {},
    path: V8SpecificMeasuresWorkerPath.v8SpecificMeasuresWorkerPath,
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
export const createLazyV8SpecificMeasuresWorker = (): V8SpecificMeasuresWorker => {
  let workerPromise: Promise<V8SpecificMeasuresWorker> | undefined
  return {
    async invoke(method, ...params) {
      workerPromise ||= launchV8SpecificMeasuresWorker()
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

export const invokeV8SpecificMeasuresWorker = async (method: string, ...params: readonly Dynamic[]): Promise<Dynamic> => {
  await using worker = await launchV8SpecificMeasuresWorker()
  return await worker.invoke(method, ...params)
}

const summaries = new WeakMap<object, string>()

/**
 * Runs a measure's compare in a short-lived worker (releaseResources runs before compare).
 * The worker also formats the summary, which is cached so the synchronous summary() can return it.
 */
export const compareInV8SpecificMeasuresWorker = async (method: string, before: Dynamic, after: Dynamic): Promise<Dynamic> => {
  const { result, summary } = await invokeV8SpecificMeasuresWorker(method, before, after)
  if (result && typeof result === 'object') {
    summaries.set(result, summary)
  }
  return result
}

export const getV8SpecificMeasureSummary = (result: Dynamic): string | undefined => {
  return result && typeof result === 'object' ? summaries.get(result) : undefined
}
