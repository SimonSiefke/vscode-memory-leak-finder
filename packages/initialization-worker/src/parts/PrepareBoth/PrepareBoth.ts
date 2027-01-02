import type { MessagePort } from 'node:worker_threads'
import { collectLaunchDiagnostics } from '../CollectLaunchDiagnostics/CollectLaunchDiagnostics.ts'
import { connectDevtools } from '../ConnectDevtools/ConnectDevtools.ts'
import { connectElectron } from '../ConnectElectron/ConnectElectron.ts'
import { createLaunchWatchdog } from '../LaunchWatchdog/LaunchWatchdog.ts'
import * as DebuggerCreateIpcConnection from '../DebuggerCreateIpcConnection/DebuggerCreateIpcConnection.ts'
import * as DebuggerCreateRpcConnection from '../DebuggerCreateRpcConnection/DebuggerCreateRpcConnection.ts'
import { DevtoolsProtocolDebugger, DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MonkeyPatchElectronScript from '../MonkeyPatchElectronScript/MonkeyPatchElectronScript.ts'
import { PortReadStream } from '../PortReadStream/PortReadStream.ts'
import * as WaitForDebuggerListening from '../WaitForDebuggerListening/WaitForDebuggerListening.ts'
import type { RpcConnection } from '../RpcConnection/RpcConnection.ts'
import * as WaitForDevtoolsListening from '../WaitForDevtoolsListening/WaitForDevtoolsListening.ts'

export const prepareBoth = async (
  secretsPath: string,
  headlessMode: boolean,
  attachedToPageTimeout: number,
  port: MessagePort,
  parsedVersion: any,
  trackFunctions: boolean,
  openDevtools: boolean,
  webSocketCompression: boolean,
  connectionId: number,
  measureId: string,
  pid: number,
  mockSourceMapSupport: boolean,
): Promise<any> => {
  const stream = new PortReadStream(port)
  const watchdog = createLaunchWatchdog({ pid })
  let electronRpc: RpcConnection | undefined
  const prepareMainProcess = async (webSocketUrl: string) => {
    watchdog.setPhase('connecting to the main process inspector')
    const electronIpc = await DebuggerCreateIpcConnection.createConnection(webSocketUrl, webSocketCompression)
    if (stream.destroyed) {
      electronIpc.dispose()
      throw new Error('IDE output closed while connecting to the main process inspector')
    }
    const rpc = DebuggerCreateRpcConnection.createRpc(electronIpc)
    electronRpc = rpc

    watchdog.setPhase('preparing the paused main process')
    const result = await connectElectron(rpc, secretsPath, headlessMode, trackFunctions, openDevtools, measureId, mockSourceMapSupport)

    watchdog.setPhase('resuming the main process')
    await DevtoolsProtocolDebugger.resume(rpc)
    watchdog.setPhase('waiting for "DevTools listening on"')
    return { ...result, rpc }
  }

  try {
    watchdog.setPhase('waiting for "Debugger listening on"')
    const webSocketUrl = await WaitForDebuggerListening.waitForDebuggerListening(stream)

    // The DevTools timeout must also reject the launch if the inspector never pauses.
    const [devtoolsWebSocketUrl, { electronObjectId, electronPid, monkeyPatchedElectronId, rpc }] = await Promise.all([
      WaitForDevtoolsListening.waitForDevtoolsListening(stream),
      prepareMainProcess(webSocketUrl),
    ])

    const connectDevtoolsPromise = connectDevtools(devtoolsWebSocketUrl, attachedToPageTimeout, measureId, webSocketCompression)

    if (headlessMode) {
      // TODO
    }

    // Always undo monkey patch immediately to allow page creation
    // When tracking, we'll pause again after function-tracker is connected
    watchdog.setPhase('undoing the startup monkey patch')
    await DevtoolsProtocolRuntime.callFunctionOn(rpc, {
      functionDeclaration: MonkeyPatchElectronScript.undoMonkeyPatch,
      objectId: monkeyPatchedElectronId,
    })

    // Wait for the page to be created by the initialization worker's connectDevtools
    watchdog.setPhase('waiting for the first page')
    const { dispose, sessionId, targetId } = await connectDevtoolsPromise

    await dispose()

    return {
      devtoolsWebSocketUrl,
      electronObjectId,
      monkeyPatchedElectronId,
      pid: electronPid ?? pid,
      sessionId,
      targetId,
      utilityContext: undefined,
      webSocketUrl,
    }
  } catch (error) {
    const phase = watchdog.getPhase()
    const diagnostics = await collectLaunchDiagnostics({ pid, platform: process.platform, rpc: electronRpc })
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[PrepareBoth] launch of PID ${pid} failed while ${phase}: ${message}${diagnostics ? `\n${diagnostics}` : ''}`)
    throw error
  } finally {
    watchdog.dispose()
    stream.destroy()
    await electronRpc?.dispose()
  }
}
