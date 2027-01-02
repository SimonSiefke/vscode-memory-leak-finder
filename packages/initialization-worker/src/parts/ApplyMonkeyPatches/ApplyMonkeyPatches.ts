import type { RpcConnection } from '../RpcConnection/RpcConnection.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MakeElectronAvailableGlobally from '../MakeElectronAvailableGlobally/MakeElectronAvailableGlobally.ts'
import * as MakeRequireAvailableGlobally from '../MakeRequireAvailableGlobally/MakeRequireAvailableGlobally.ts'
import { monkeyPatchElectronHeadlessMode } from '../MonkeyPatchElectronHeadlessMode/MonkeyPatchElectronHeadlessMode.ts'
import { getMonkeyPatchElectronSafeStorageScript } from '../MonkeyPatchElectronSafeStorageScript/MonkeyPatchElectronSafeStorageScript.ts'
import * as MonkeyPatchElectronIpcMain from '../MonkeyPatchElectronScript/MonkeyPatchElectronIpcMain.ts'
import * as MonkeyPatchElectronScript from '../MonkeyPatchElectronScript/MonkeyPatchElectronScript.ts'
import { getMonkeyPatchElectronUtilityProcessScript } from '../MonkeyPatchElectronUtilityProcessScript/MonkeyPatchElectronUtilityProcessScript.ts'
import { mockSourceMapSupportEntryPath } from '../MockSourceMapSupportEntryPath/MockSourceMapSupportEntryPath.ts'
import { openDevtoolsScript } from '../OpenDevtoolsScript/OpenDevtoolsScript.ts'

const isIpcMessagesMeasure = (measureId: string): boolean => {
  return (
    measureId === 'ipcMessageCount' ||
    measureId === 'ipcmessagecount' ||
    measureId === 'ipcMessagesFromStart' ||
    measureId === 'ipcmessagesfromstart' ||
    measureId === 'ipc-messages-from-start'
  )
}

export const applyMonkeyPatches = async (
  electronRpc: RpcConnection,
  electronObjectId: string,
  requireObjectId: string,
  secretsPath: string,
  headlessMode: boolean,
  trackFunctions: boolean,
  openDevtools: boolean,
  measureId?: string,
  mockSourceMapSupport = false,
): Promise<string> => {
  // TODO do this in parallel

  const monkeyPatchedElectron = await DevtoolsProtocolRuntime.callFunctionOn(electronRpc, {
    functionDeclaration: MonkeyPatchElectronScript.monkeyPatchElectronScript,
    objectId: electronObjectId,
  })

  if (measureId && isIpcMessagesMeasure(measureId)) {
    await DevtoolsProtocolRuntime.callFunctionOn(electronRpc, {
      functionDeclaration: MonkeyPatchElectronIpcMain.monkeyPatchElectronIpcMain,
      objectId: electronObjectId,
    })
  }

  if (mockSourceMapSupport) {
    await DevtoolsProtocolRuntime.callFunctionOn(electronRpc, {
      functionDeclaration: getMonkeyPatchElectronUtilityProcessScript({ entryPath: mockSourceMapSupportEntryPath }),
      objectId: electronObjectId,
    })
  }

  if (headlessMode) {
    await DevtoolsProtocolRuntime.callFunctionOn(electronRpc, {
      functionDeclaration: monkeyPatchElectronHeadlessMode,
      objectId: electronObjectId,
    })
  }

  await Promise.all([
    MakeElectronAvailableGlobally.makeElectronAvailableGlobally(electronRpc, electronObjectId),
    MakeRequireAvailableGlobally.makeRequireAvailableGlobally(electronRpc, requireObjectId),
  ])

  if (secretsPath) {
    await DevtoolsProtocolRuntime.callFunctionOn(electronRpc, {
      functionDeclaration: getMonkeyPatchElectronSafeStorageScript({ secretsPath }),
      objectId: electronObjectId,
    })
  }

  if (openDevtools) {
    await DevtoolsProtocolRuntime.evaluate(electronRpc, {
      awaitPromise: false,
      expression: openDevtoolsScript,
    })
  }

  return monkeyPatchedElectron.objectId
}
