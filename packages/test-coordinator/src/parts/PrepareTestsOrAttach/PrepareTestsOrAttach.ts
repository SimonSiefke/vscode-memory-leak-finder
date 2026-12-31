import { createServer } from 'node:net'
import { connectWorkers } from '../ConnectWorkers/ConnectWorkers.ts'
import * as PrepareTests from '../PrepareTests/PrepareTests.ts'

interface State {
  promise: Promise<any> | undefined
}

export const state: State = {
  promise: undefined,
}

export interface PrepareTestsAndAttachOptions {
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
  readonly headlessMode: boolean
  readonly ide: string
  readonly ideVersion: string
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
  readonly measureId: string
  readonly measureNodeSubprocess?: boolean
  readonly subprocessRuntime?: 'bun' | 'node'
  readonly measureNode: boolean
  readonly openDevtools: boolean
  readonly webSocketCompression: boolean
  readonly pageObjectPath: string
  readonly platform: string
  readonly preparedVscodePath?: string
  readonly proxyTestFolderName: string
  readonly recordVideo: boolean
  readonly runMode: number
  readonly screencastQuality: number
  readonly timeouts: any
  readonly trackFunctions: boolean
  readonly updateUrl: string
  readonly useProxyMock: boolean
  readonly vscodePath: string
  readonly vscodeVersion: string
}

const listen = async (server: ReturnType<typeof createServer>): Promise<number> => {
  const { promise, reject, resolve } = Promise.withResolvers<void>()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    resolve()
  })
  await promise
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to determine ephemeral port')
  }
  return address.port
}

const closeServer = async (server: ReturnType<typeof createServer>): Promise<void> => {
  const { promise, reject, resolve } = Promise.withResolvers<void>()
  server.close((error) => {
    if (error) {
      reject(error)
      return
    }
    resolve()
  })
  await promise
}

const getRandomPort = async (): Promise<number> => {
  const server = createServer()
  const port = await listen(server)
  await closeServer(server)
  return port
}

export const prepareTestsAndAttach = async (options: PrepareTestsAndAttachOptions) => {
  const {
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
    inspectProcess = '',
    inspectPtyHost,
    inspectPtyHostPort,
    inspectSharedProcess,
    inspectSharedProcessPort,
    measureId,
    measureNode,
    measureNodeSubprocess = false,
    subprocessRuntime = 'node',
    openDevtools,
    webSocketCompression,
    pageObjectPath,
    platform,
    preparedVscodePath = '',
    proxyTestFolderName,
    recordVideo,
    runMode,
    screencastQuality,
    timeouts,
    trackFunctions,
    updateUrl,
    useProxyMock,
    vscodePath,
    vscodeVersion,
  } = options
  const isFirst = state.promise === undefined
  if (isFirst) {
    state.promise = PrepareTests.prepareTests({
      arch,
      attachedToPageTimeout,
      buildVscodeMinified,
      clearExtensions,
      commit,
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
      inspectPtyHost,
      inspectPtyHostPort,
      inspectSharedProcess,
      inspectSharedProcessPort,
      measureId,
      openDevtools,
      webSocketCompression,
      pageObjectPath,
      platform,
      preparedVscodePath,
      proxyTestFolderName,
      recordVideo,
      runMode,
      timeouts,
      trackFunctions,
      updateUrl,
      useProxyMock,
      vscodePath,
      vscodeVersion,
    })
  }
  const result = await state.promise
  const externalInspectPort = measureNodeSubprocess ? await getRandomPort() : 0

  const {
    devtoolsWebSocketUrl,
    electronObjectId,
    functionTrackerRpc,
    initializationWorkerRpc,
    parsedVersion,
    pid,
    utilityContext,
    webSocketUrl,
  } = await result

  const { memoryRpc, testWorkerRpc, videoRpc } = await connectWorkers(
    platform,
    arch,
    recordVideo,
    compressVideo,
    screencastQuality,
    connectionId,
    devtoolsWebSocketUrl,
    webSocketUrl,
    electronObjectId,
    attachedToPageTimeout,
    measureId,
    idleTimeout,
    pageObjectPath,
    parsedVersion,
    pid,
    timeouts,
    utilityContext,
    runMode,
    measureNode,
    inspectSharedProcess,
    inspectExtensions,
    inspectIntegratedBrowser,
    inspectProcess,
    inspectPtyHost,
    enableExtensions,
    inspectPtyHostPort,
    inspectSharedProcessPort,
    inspectExtensionsPort,
    trackFunctions,
    webSocketCompression,
    measureNodeSubprocess,
    externalInspectPort,
    subprocessRuntime,
  )
  return {
    devtoolsWebSocketUrl,
    functionTrackerRpc,
    initializationWorkerRpc,
    memoryRpc,
    pid,
    testWorkerRpc,
    videoRpc,
    webSocketUrl,
  }
}
