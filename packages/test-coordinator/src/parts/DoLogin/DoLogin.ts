import type { RunTestsResult } from '../RunTestsResult/RunTestsResult.ts'
import * as PrepareTestsOrAttach from '../PrepareTestsOrAttach/PrepareTestsOrAttach.ts'

export interface LoginOptions {
  readonly arch: string
  readonly attachedToPageTimeout: number
  readonly buildVscodeMinified: boolean
  readonly clearExtensions: boolean
  readonly commit: string
  readonly compressVideo: boolean
  readonly connectionId: number
  readonly cwd: string
  readonly downloadUserDataZipFileToken: string
  readonly downloadUserDataZipFileUrl: string
  readonly enableExtensions: boolean
  readonly enableProxy: boolean
  readonly launchAgentWindow?: boolean | undefined
  readonly filterValue: string
  readonly headlessMode: boolean
  readonly ide: any
  readonly ideVersion: any
  readonly idleTimeout: number
  readonly insidersCommit: string
  readonly inspectExtensions: boolean
  readonly inspectExtensionsPort: number
  readonly inspectIntegratedBrowser: boolean
  readonly inspectProcess?: string
  readonly inspectPtyHost: boolean
  readonly inspectPtyHostPort: number
  readonly inspectSharedProcess: boolean
  readonly inspectSharedProcessPort: number
  readonly measure: string
  readonly measureNode: boolean
  readonly measureNodeSubprocess?: boolean
  readonly openDevtools: boolean
  readonly webSocketCompression: boolean
  readonly pageObjectPathResolved: string
  readonly platform: string
  readonly proxyTestFolderName: string
  readonly recordVideo: boolean
  readonly runMode: number
  readonly screencastQuality: number
  readonly subprocessRuntime?: 'bun' | 'node'
  readonly timeouts: any
  readonly trackFunctions: boolean
  readonly updateUrl: string
  readonly useProxyMock: boolean
  readonly vscodePath: string
  readonly vscodeVersion: string
}

export const doLogin = async ({
  arch,
  attachedToPageTimeout,
  buildVscodeMinified,
  clearExtensions,
  commit,
  compressVideo,
  connectionId,
  cwd,
  downloadUserDataZipFileToken,
  downloadUserDataZipFileUrl,
  enableExtensions,
  enableProxy,
  launchAgentWindow,
  filterValue,
  headlessMode,
  ide,
  ideVersion,
  idleTimeout,
  insidersCommit,
  inspectExtensions,
  inspectExtensionsPort,
  inspectIntegratedBrowser,
  inspectProcess = '',
  inspectPtyHost,
  inspectPtyHostPort,
  inspectSharedProcess,
  inspectSharedProcessPort,
  measure,
  measureNode,
  measureNodeSubprocess = false,
  openDevtools,
  webSocketCompression,
  pageObjectPathResolved,
  platform,
  proxyTestFolderName,
  recordVideo,
  runMode,
  screencastQuality,
  subprocessRuntime = 'node',
  timeouts,
  trackFunctions,
  updateUrl,
  useProxyMock,
  vscodePath,
  vscodeVersion,
}: LoginOptions): Promise<RunTestsResult> => {
  const { functionTrackerRpc, initializationWorkerRpc, memoryRpc, testWorkerRpc, videoRpc } =
    await PrepareTestsOrAttach.prepareTestsAndAttach({
      arch,
      attachedToPageTimeout,
      buildVscodeMinified,
      clearExtensions,
      commit,
      compressVideo,
      connectionId,
      cwd,
      downloadUserDataZipFileToken,
      downloadUserDataZipFileUrl,
      enableExtensions,
      enableProxy,
      launchAgentWindow,
      headlessMode,
      ide,
      ideVersion,
      idleTimeout,
      insidersCommit,
      inspectExtensions,
      inspectExtensionsPort,
      inspectIntegratedBrowser,
      inspectProcess,
      inspectPtyHost,
      inspectPtyHostPort,
      inspectSharedProcess,
      inspectSharedProcessPort,
      measureId: measure,
      measureNode,
      measureNodeSubprocess,
      openDevtools,
      webSocketCompression,
      pageObjectPath: pageObjectPathResolved,
      platform,
      proxyTestFolderName,
      recordVideo,
      runMode,
      screencastQuality,
      subprocessRuntime,
      timeouts,
      trackFunctions,
      updateUrl,
      useProxyMock,
      vscodePath,
      vscodeVersion,
    })
  // Wait for user to interrupt (Ctrl+C) or terminate the process
  const { promise, resolve } = Promise.withResolvers<void>()
  const cleanup = async () => {
    await testWorkerRpc.dispose()
    await memoryRpc?.dispose()
    await videoRpc?.dispose()
    await functionTrackerRpc?.dispose()
    if (initializationWorkerRpc) {
      await initializationWorkerRpc.dispose()
    }
    resolve()
  }
  process.once('SIGINT', cleanup)
  process.once('SIGTERM', cleanup)
  // The IDE is now running. User can login manually and then press Ctrl+C when done
  await promise
  return {
    duration: 0,
    failed: 0,
    filterValue,
    leaked: 0,
    passed: 0,
    skipped: 0,
    skippedFailed: 0,
    total: 0,
    type: 'success',
  }
}
