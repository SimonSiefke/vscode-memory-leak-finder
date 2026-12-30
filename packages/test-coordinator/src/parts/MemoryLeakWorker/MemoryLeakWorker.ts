import { NodeWorkerRpcParent } from '@lvce-editor/rpc'
import * as Assert from '../Assert/Assert.ts'
import * as CommandMapRef from '../CommandMapRef/CommandMapRef.ts'
import * as MemoryLeakWorkerUrl from '../MemoryLeakWorkerUrl/MemoryLeakWorkerUrl.ts'
import * as TestWorkerCommandType from '../TestWorkerCommandType/TestWorkerCommandType.ts'

interface ExternalRuntimeInfo {
  readonly args: readonly string[]
  readonly command: string
  readonly inspectPort: number
  readonly pid: number
  readonly runtimeName: string
}

const matchesProcess = (runtimeInfo: ExternalRuntimeInfo, inspectProcess: string): boolean => {
  const values = [runtimeInfo.command, ...runtimeInfo.args]
  return values.some((value) => value.includes(inspectProcess))
}

export interface StartWorkerOptions {
  readonly attachedToPageTimeout: number
  readonly connectionId: number
  readonly devtoolsWebSocketUrl: string
  readonly electronWebSocketUrl: string
  readonly excludedTargetIds?: readonly string[]
  readonly externalInspectPort?: number
  readonly inspectExtensions?: boolean
  readonly inspectExtensionsPort: number
  readonly inspectIntegratedBrowser?: boolean
  readonly inspectProcess?: string
  readonly inspectPtyHost?: boolean
  readonly inspectPtyHostPort: number
  readonly inspectSharedProcess?: boolean
  readonly inspectSharedProcessPort: number
  readonly measureId: string
  readonly measureNode?: boolean
  readonly measureNodeSubprocess?: boolean
  readonly pid: number
  readonly subprocessRuntime?: 'bun' | 'node'
  readonly testWorkerRpc?: any
  readonly webSocketCompression: boolean
}

/** Starts a worker that measures the renderer, unless one of the other targets is selected. */
export const startWorker = async ({
  attachedToPageTimeout,
  connectionId,
  devtoolsWebSocketUrl,
  electronWebSocketUrl,
  excludedTargetIds = [],
  externalInspectPort = 0,
  inspectExtensions = false,
  inspectExtensionsPort,
  inspectIntegratedBrowser = false,
  inspectProcess = '',
  inspectPtyHost = false,
  inspectPtyHostPort,
  inspectSharedProcess = false,
  inspectSharedProcessPort,
  measureId,
  measureNode = false,
  measureNodeSubprocess = false,
  pid,
  subprocessRuntime = 'node',
  testWorkerRpc,
  webSocketCompression,
}: StartWorkerOptions) => {
  Assert.string(devtoolsWebSocketUrl)
  const externalRuntimeInfo =
    inspectProcess && testWorkerRpc
      ? ((await testWorkerRpc.invoke(
          TestWorkerCommandType.GetExternalRuntimeInfo,
          connectionId,
          inspectProcess,
          pid,
        )) as ExternalRuntimeInfo)
      : undefined
  if (externalRuntimeInfo && !matchesProcess(externalRuntimeInfo, inspectProcess)) {
    throw new Error(
      `Expected external runtime command to include ${JSON.stringify(inspectProcess)} but got ${[
        externalRuntimeInfo.command,
        ...externalRuntimeInfo.args,
      ].join(' ')}`,
    )
  }
  const rpc = await NodeWorkerRpcParent.create({
    commandMap: CommandMapRef.commandMapRef,
    path: MemoryLeakWorkerUrl.memoryLeakWorkerUrl,
    stdio: 'inherit',
  })
  await rpc.invoke(
    'ConnectDevtools.connectDevtools',
    devtoolsWebSocketUrl,
    electronWebSocketUrl,
    connectionId,
    measureId,
    attachedToPageTimeout,
    measureNode || measureNodeSubprocess,
    inspectSharedProcess,
    inspectExtensions,
    inspectIntegratedBrowser,
    inspectPtyHost,
    inspectPtyHostPort,
    inspectSharedProcessPort,
    inspectExtensionsPort,
    pid,
    excludedTargetIds,
    Boolean(externalRuntimeInfo) || measureNodeSubprocess,
    externalRuntimeInfo?.inspectPort ?? externalInspectPort,
    externalRuntimeInfo?.runtimeName ?? (measureNodeSubprocess ? subprocessRuntime : ''),
    webSocketCompression,
    measureNodeSubprocess,
  )
  return rpc
}
