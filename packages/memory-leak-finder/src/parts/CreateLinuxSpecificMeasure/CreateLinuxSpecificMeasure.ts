import { randomUUID } from 'node:crypto'
import { NodeForkedProcessRpcParent } from '@lvce-editor/rpc'
import * as LinuxSpecificMeasuresWorkerPath from '../LinuxSpecificMeasuresWorkerPath/LinuxSpecificMeasuresWorkerPath.ts'
import type { Dynamic } from '../Types/Types.ts'

// The logic of linux specific measures (perf, procfs, cgroups, BCC) lives in the
// linux-specific-measures worker. It is only forked once such a measure starts.

export interface LinuxSpecificMeasuresWorker {
  readonly invoke: (method: string, ...params: readonly Dynamic[]) => Promise<Dynamic>
  readonly dispose: () => Promise<void>
}

export interface LinuxSpecificMeasureState {
  readonly sessionId: string
  readonly options: Dynamic
  readonly session: Dynamic
  worker?: Promise<LinuxSpecificMeasuresWorker> | undefined
  created?: Promise<void>
  released: boolean
  compareState: Dynamic
}

interface Evaluation {
  readonly isLeak: boolean
  readonly summary: Dynamic
}

export interface LinuxSpecificMeasureOptions {
  /** Computes extra start arguments in the main process, e.g. values that need a DevTools connection. */
  readonly getStartArgs?: (session: Dynamic) => Promise<readonly Dynamic[]>
}

const launchWorker = async (): Promise<LinuxSpecificMeasuresWorker> => {
  const rpc = await NodeForkedProcessRpcParent.create({
    commandMap: {},
    path: LinuxSpecificMeasuresWorkerPath.linuxSpecificMeasuresWorkerPath,
    stdio: 'inherit',
  })
  return {
    dispose: () => rpc.dispose(),
    invoke: (method, ...params) => rpc.invoke(method, ...params),
  }
}

const getCreateOptions = (session: Dynamic): Dynamic => {
  const options: Record<string, number> = {}
  for (const key of ['pid', 'connectionId']) {
    if (typeof session?.[key] === 'number') {
      options[key] = session[key]
    }
  }
  return options
}

const getWorker = async (state: LinuxSpecificMeasureState, name: string): Promise<LinuxSpecificMeasuresWorker> => {
  if (state.released) {
    throw new Error(`Linux specific measure ${name} was already released`)
  }
  state.worker ||= launchWorker()
  const worker = await state.worker
  state.created ||= worker.invoke('Measure.create', state.sessionId, name, state.options)
  await state.created
  return worker
}

export const createLinuxSpecificMeasure = (id: string, name: string, { getStartArgs }: LinuxSpecificMeasureOptions = {}) => {
  // compare results are evaluated in the worker; isLeak and summary look them up synchronously.
  const evaluations = new WeakMap<object, Evaluation>()

  return {
    id,
    targets: [] as readonly Dynamic[],

    create(session: Dynamic) {
      const state: LinuxSpecificMeasureState = {
        compareState: null,
        options: getCreateOptions(session),
        released: false,
        session,
        sessionId: randomUUID(),
      }
      return [state]
    },

    async start(state: LinuxSpecificMeasureState) {
      const worker = await getWorker(state, name)
      const extraArgs = getStartArgs ? await getStartArgs(state.session) : []
      return worker.invoke('Measure.start', state.sessionId, extraArgs)
    },

    async stop(state: LinuxSpecificMeasureState) {
      const worker = await getWorker(state, name)
      return worker.invoke('Measure.stop', state.sessionId)
    },

    async releaseResources(state: LinuxSpecificMeasureState) {
      state.released = true
      const pending = state.worker
      state.worker = undefined
      if (!pending) {
        return
      }
      const worker = await pending.catch(() => undefined)
      if (!worker) {
        return
      }
      try {
        state.compareState = await worker.invoke('Measure.releaseResources', state.sessionId)
      } finally {
        await worker.dispose()
      }
    },

    async compare(before: Dynamic, after: Dynamic, _context: Dynamic, state?: LinuxSpecificMeasureState) {
      // releaseResources runs before compare, so compare uses its own short-lived worker.
      const worker = await launchWorker()
      try {
        const evaluation = await worker.invoke('Measure.compare', name, before, after, state?.compareState ?? null)
        if (evaluation.result && typeof evaluation.result === 'object') {
          evaluations.set(evaluation.result, { isLeak: evaluation.isLeak, summary: evaluation.summary })
        }
        return evaluation.result
      } finally {
        await worker.dispose()
      }
    },

    isLeak(result: Dynamic): boolean {
      const evaluation = result && typeof result === 'object' ? evaluations.get(result) : undefined
      return evaluation ? evaluation.isLeak : result?.isLeak === true
    },

    summary(result: Dynamic): Dynamic {
      const evaluation = result && typeof result === 'object' ? evaluations.get(result) : undefined
      return evaluation?.summary
    },
  }
}
