import type { Rpc } from '@lvce-editor/rpc'
import * as Assert from '../Assert/Assert.ts'
import * as TestWorkerCommandType from '../TestWorkerCommandType/TestWorkerCommandType.ts'

export const testWorkerTearDownTest = (rpc: Rpc, connectionId: number, absolutePath: string) => {
  Assert.object(rpc)
  Assert.string(absolutePath)
  return rpc.invoke(TestWorkerCommandType.TearDownTest, connectionId, absolutePath)
}
