import * as CanUseIdleCallback from '../CanUseIdleCallback/CanUseIdleCallback.ts'
import * as KillExistingIdeInstances from '../KillExistingIdeInstances/KillExistingIdeInstances.ts'
import { prepareBoth } from '../PrepareBoth/PrepareBoth.ts'

export interface PrepareTestsOptions {
  readonly arch: string
  readonly attachedToPageTimeout: number
  readonly buildVscodeMinified: boolean
  readonly clearExtensions: boolean
  readonly commit: string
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
  readonly inspectPtyHost: boolean
  readonly inspectPtyHostPort: number
  readonly inspectSharedProcess: boolean
  readonly inspectSharedProcessPort: number
  readonly measureId: string
  readonly openDevtools: boolean
  readonly mockSourceMapSupport: boolean
  readonly webSocketCompression: boolean
  readonly pageObjectPath: string
  readonly platform: string
  readonly preparedVscodePath: string
  readonly proxyTestFolderName: string
  readonly recordVideo: boolean
  readonly runMode: number
  readonly timeouts: any
  readonly trackFunctions: boolean
  readonly updateUrl: string
  readonly useProxyMock: boolean
  readonly vscodePath: string
  readonly vscodeVersion: string
}

export const prepareTests = async (options: PrepareTestsOptions) => {
  const {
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
    insidersCommit,
    inspectExtensions,
    inspectExtensionsPort,
    inspectPtyHost,
    inspectPtyHostPort,
    inspectSharedProcess,
    inspectSharedProcessPort,
    measureId,
    openDevtools,
    mockSourceMapSupport,
    webSocketCompression,
    platform,
    preparedVscodePath,
    proxyTestFolderName,
    trackFunctions,
    updateUrl,
    useProxyMock,
    vscodePath,
    vscodeVersion,
  } = options
  const isFirstConnection = true
  const canUseIdleCallback = CanUseIdleCallback.canUseIdleCallback(headlessMode)
  await KillExistingIdeInstances.killExisingIdeInstances(ide)
  const { devtoolsWebSocketUrl, electronObjectId, initializationWorkerRpc, parsedVersion, pid, utilityContext, webSocketUrl } =
    await prepareBoth({
      arch,
      attachedToPageTimeout,
      buildVscodeMinified,
      canUseIdleCallback,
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
      insidersCommit,
      inspectExtensions,
      inspectExtensionsPort,
      inspectPtyHost,
      inspectPtyHostPort,
      inspectSharedProcess,
      inspectSharedProcessPort,
      isFirstConnection,
      measureId,
      openDevtools,
      mockSourceMapSupport,
      webSocketCompression,
      platform,
      preparedVscodePath,
      proxyTestFolderName,
      trackFunctions,
      updateUrl,
      useProxyMock,
      vscodePath,
      vscodeVersion,
    })

  return {
    devtoolsWebSocketUrl,
    electronObjectId,
    initializationWorkerRpc,
    parsedVersion,
    pid,
    utilityContext,
    webSocketUrl,
  }
}
