import { NodeForkedProcessRpcClient } from '@lvce-editor/rpc'
import * as CommandMap from '../CommandMap/CommandMap.ts'

const handleUncaughtExceptionMonitor = (error: Error): void => {
  console.error(error)
  console.error(`[windows specific measures worker] uncaught exception: ${error}`)
}

export const main = async (): Promise<void> => {
  process.on('uncaughtExceptionMonitor', handleUncaughtExceptionMonitor)
  await NodeForkedProcessRpcClient.create({
    commandMap: CommandMap.commandMap,
  })
}
