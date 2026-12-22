import type { Rpc } from '@lvce-editor/rpc'
import type { PrepareTestsAndAttachOptions } from '../PrepareTestsOrAttach/PrepareTestsOrAttach.ts'
import { emptyRpc } from '../EmptyRpc/EmptyRpc.ts'
import * as PrepareTestsOrAttach from '../PrepareTestsOrAttach/PrepareTestsOrAttach.ts'

export interface Workers {
  readonly devtoolsWebSocketUrl: string
  readonly functionTrackerRpc: Rpc
  readonly initializationWorkerRpc: Rpc
  // Some targets only exist after the test setup, so this worker is replaced while a test runs.
  memoryRpc: Rpc
  readonly pid: number
  readonly testWorkerRpc: Rpc
  readonly videoRpc: Rpc
  readonly webSocketUrl: string
}

const DisposeTimeout = 10_000

export const createEmptyWorkers = (): Workers => ({
  devtoolsWebSocketUrl: '',
  functionTrackerRpc: emptyRpc,
  initializationWorkerRpc: emptyRpc,
  memoryRpc: emptyRpc,
  pid: 0,
  testWorkerRpc: emptyRpc,
  videoRpc: emptyRpc,
  webSocketUrl: '',
})

/** Launches the app and connects all workers to it. */
export const launchWorkers = async (options: PrepareTestsAndAttachOptions): Promise<Workers> => {
  PrepareTestsOrAttach.state.promise = undefined
  const prepared = await PrepareTestsOrAttach.prepareTestsAndAttach(options)
  return {
    devtoolsWebSocketUrl: prepared.devtoolsWebSocketUrl,
    functionTrackerRpc: prepared.functionTrackerRpc || emptyRpc,
    initializationWorkerRpc: prepared.initializationWorkerRpc || emptyRpc,
    memoryRpc: prepared.memoryRpc || emptyRpc,
    pid: prepared.pid,
    testWorkerRpc: prepared.testWorkerRpc || emptyRpc,
    videoRpc: prepared.videoRpc || emptyRpc,
    webSocketUrl: prepared.webSocketUrl,
  }
}

export const disposeWorker = async (name: string, rpc: Rpc): Promise<void> => {
  let timeout: ReturnType<typeof setTimeout> | undefined
  let didTimeOut: boolean
  try {
    didTimeOut = await Promise.race([
      rpc.dispose().then(() => false),
      new Promise<true>((resolve) => {
        timeout = setTimeout(() => resolve(true), DisposeTimeout)
      }),
    ])
  } finally {
    if (timeout) {
      clearTimeout(timeout)
    }
  }
  if (didTimeOut) {
    console.warn(`Timed out disposing ${name} worker after ${DisposeTimeout}ms`)
  }
}

export const disposeWorkers = async (workers: Workers): Promise<void> => {
  const { functionTrackerRpc, initializationWorkerRpc, memoryRpc, testWorkerRpc, videoRpc } = workers
  await Promise.all([
    disposeWorker('function tracker', functionTrackerRpc),
    disposeWorker('memory', memoryRpc),
    disposeWorker('test', testWorkerRpc),
    disposeWorker('video', videoRpc),
  ])
  await disposeWorker('initialization', initializationWorkerRpc)
}
