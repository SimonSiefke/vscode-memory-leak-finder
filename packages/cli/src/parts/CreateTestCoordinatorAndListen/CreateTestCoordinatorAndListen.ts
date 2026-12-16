import type { Rpc } from '@lvce-editor/rpc'
import * as HandleTestStderrData from '../HandleTestStderrData/HandleTestStderrData.ts'
import * as HandleTestStdoutData from '../HandleTestStdoutData/HandleTestStdoutData.ts'
import * as TestCoordinator from '../TestCoordinator/TestCoordinator.ts'

export const createTestCoordinatorAndListen = async (): Promise<Rpc> => {
  const rpc = await TestCoordinator.listen()
  // @ts-expect-error
  rpc.stdout.on('data', HandleTestStdoutData.handleStdoutData)
  // @ts-expect-error
  rpc.stderr.on('data', HandleTestStderrData.handleStderrData)
  return rpc
}
