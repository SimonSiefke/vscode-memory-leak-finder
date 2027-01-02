import type { RpcConnection } from '../RpcConnection/RpcConnection.ts'
import { applyMonkeyPatches } from '../ApplyMonkeyPatches/ApplyMonkeyPatches.ts'
import * as DevtoolsEventType from '../DevtoolsEventType/DevtoolsEventType.ts'
import { DevtoolsProtocolDebugger, DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import { VError } from '../VError/VError.ts'

const waitForNodeDebugger = async (rpc: RpcConnection): Promise<void> => {
  // The socket can open before Node enters its --inspect-brk wait. An early
  // runIfWaitingForDebugger succeeds but has no effect on a later wait.
  const waiting = rpc.once('NodeRuntime.waitingForDebugger')
  const { error } = (await rpc.invoke('NodeRuntime.enable')) as { error?: { code: number; message: string } }
  if (error?.code === -32601) {
    // Older Electron versions don't expose this notification.
    return
  }
  if (error) {
    throw new Error(error.message)
  }
  await waiting
}

const waitForDebuggerToBePaused = async (rpc: RpcConnection) => {
  try {
    const msg = await rpc.once(DevtoolsEventType.DebuggerPaused)
    return msg
  } catch (error) {
    throw new VError(error, `Failed to wait for debugger`)
  }
}

export const connectElectron = async (
  electronRpc: RpcConnection,
  secretsPath: string,
  headlessMode: boolean,
  trackFunctions: boolean,
  openDevtools: boolean,
  measureId?: string,
  mockSourceMapSupport = false,
) => {
  const debuggerPausedPromise = waitForDebuggerToBePaused(electronRpc)
  await Promise.all([
    DevtoolsProtocolDebugger.enable(electronRpc),
    DevtoolsProtocolRuntime.enable(electronRpc),
    waitForNodeDebugger(electronRpc),
  ])
  await DevtoolsProtocolRuntime.runIfWaitingForDebugger(electronRpc)
  const msg = await debuggerPausedPromise
  const callFrame = msg.params.callFrames[0]
  const { callFrameId } = callFrame

  // TODO do this in parallel
  const electron = await DevtoolsProtocolDebugger.evaluateOnCallFrame(electronRpc, {
    callFrameId,
    expression: `require('electron')`,
    generatePreview: true,
    includeCommandLineAPI: true,
  })
  const require = await DevtoolsProtocolDebugger.evaluateOnCallFrame(electronRpc, {
    callFrameId,
    expression: `require`,
    generatePreview: true,
    includeCommandLineAPI: true,
  })
  const electronPidResult = await DevtoolsProtocolDebugger.evaluateOnCallFrame(electronRpc, {
    callFrameId,
    expression: `process.pid`,
    generatePreview: true,
    includeCommandLineAPI: true,
    returnByValue: true,
  })

  const electronObjectId = electron.result.result.objectId
  const requireObjectId = require.result.result.objectId
  const electronPid = electronPidResult.result.result.value

  const monkeyPatchedElectronId = await applyMonkeyPatches(
    electronRpc,
    electronObjectId,
    requireObjectId,
    secretsPath,
    headlessMode,
    trackFunctions,
    openDevtools,
    measureId,
    mockSourceMapSupport,
  )

  await DevtoolsProtocolRuntime.runIfWaitingForDebugger(electronRpc)

  return {
    electronObjectId,
    electronPid: typeof electronPid === 'number' && Number.isFinite(electronPid) ? electronPid : undefined,
    monkeyPatchedElectronId: monkeyPatchedElectronId,
  }
}
