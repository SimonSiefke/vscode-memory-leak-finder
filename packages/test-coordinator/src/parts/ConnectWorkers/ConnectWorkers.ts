import { emptyRpc } from '../EmptyRpc/EmptyRpc.ts'
import * as LaunchTestWorker from '../LaunchTestWorker/LaunchTestWorker.ts'
import * as MemoryLeakWorker from '../MemoryLeakWorker/MemoryLeakWorker.ts'
import * as VideoRecording from '../VideoRecording/VideoRecording.ts'

export const connectWorkers = async (
  platform: string,
  arch: string,
  recordVideo: boolean,
  compressVideo: boolean,
  screencastQuality: number,
  connectionId: number,
  devtoolsWebSocketUrl: string,
  webSocketUrl: string,
  electronObjectId: string,
  attachedToPageTimeout: number,
  measureId: string,
  idleTimeout: number,
  pageObjectPath: string,
  parsedIdeVersion: any,
  pid: number,
  timeouts: boolean,
  utilityContext: any,
  runMode: number,
  measureNode: boolean,
  inspectSharedProcess: boolean,
  inspectExtensions: boolean,
  inspectIntegratedBrowser: boolean,
  inspectProcess = '',
  inspectPtyHost: boolean,
  enableExtensions: boolean,
  inspectPtyHostPort: number,
  inspectSharedProcessPort: number,
  inspectExtensionsPort: number,
  trackFunctions: boolean,
  webSocketCompression: boolean,
  measureNodeSubprocess = false,
  externalInspectPort = 0,
  subprocessRuntime: 'bun' | 'node' = 'node',
) => {
  const promises: Promise<any>[] = []
  if (recordVideo) {
    promises.push(
      VideoRecording.start(
        platform,
        arch,
        devtoolsWebSocketUrl,
        attachedToPageTimeout,
        idleTimeout,
        screencastQuality,
        compressVideo,
        webSocketCompression,
      ),
    )
  } else {
    promises.push(Promise.resolve(undefined))
  }
  promises.push(
    LaunchTestWorker.launchTestWorker(
      platform,
      runMode,
      connectionId,
      devtoolsWebSocketUrl,
      electronObjectId,
      webSocketUrl,
      idleTimeout,
      pageObjectPath,
      parsedIdeVersion,
      timeouts,
      utilityContext,
      attachedToPageTimeout,
      inspectSharedProcess,
      inspectExtensions,
      inspectPtyHost,
      enableExtensions,
      inspectPtyHostPort,
      inspectSharedProcessPort,
      inspectExtensionsPort,
      trackFunctions,
      webSocketCompression,
      externalInspectPort,
      subprocessRuntime,
    ),
  )
  const startMemoryWorker = () =>
    MemoryLeakWorker.startWorker({
      attachedToPageTimeout,
      connectionId,
      devtoolsWebSocketUrl,
      electronWebSocketUrl: webSocketUrl,
      externalInspectPort,
      inspectExtensions,
      inspectExtensionsPort,
      inspectIntegratedBrowser,
      inspectPtyHost,
      inspectPtyHostPort,
      inspectSharedProcess,
      inspectSharedProcessPort,
      measureId,
      measureNode,
      measureNodeSubprocess,
      pid,
      subprocessRuntime,
      webSocketCompression,
    })
  // The renderer measure only needs the page session, so its worker can start
  // while the test worker waits for the workbench. Shared process, extension
  // host and pty host targets may only exist once the workbench is ready.
  const needsMemoryWorker = !inspectIntegratedBrowser && !inspectProcess
  const canStartMemoryWorkerEarly = needsMemoryWorker && !inspectSharedProcess && !inspectExtensions && !inspectPtyHost
  const earlyMemoryRpcPromise = canStartMemoryWorkerEarly ? startMemoryWorker() : undefined
  // Mark a failure as handled until it is awaited below.
  earlyMemoryRpcPromise?.catch(() => {})
  let videoRpc
  let testWorkerRpc
  try {
    ;[videoRpc, testWorkerRpc] = await Promise.all(promises)
  } catch (error) {
    if (earlyMemoryRpcPromise) {
      await earlyMemoryRpcPromise.then(
        (rpc) => rpc.dispose(),
        () => {},
      )
    }
    throw error
  }

  let memoryRpc
  if (!needsMemoryWorker) {
    memoryRpc = emptyRpc
  } else if (earlyMemoryRpcPromise) {
    memoryRpc = await earlyMemoryRpcPromise
  } else {
    memoryRpc = await startMemoryWorker()
  }

  return {
    memoryRpc,
    testWorkerRpc,
    videoRpc,
  }
}
