import type { Rpc } from '@lvce-editor/rpc'
import * as Assert from '../Assert/Assert.ts'
import * as TestWorkerCommandType from '../TestWorkerCommandType/TestWorkerCommandType.ts'

export const testWorkerRunTest = (
  rpc: Rpc,
  connectionId: number,
  absolutePath: string,
  forceRun: boolean,
  runMode: number,
  platform: string,
) => {
  Assert.object(rpc)
  Assert.string(absolutePath)
  Assert.boolean(forceRun)
  Assert.string(platform)
  return rpc.invoke(TestWorkerCommandType.RunTest, connectionId, absolutePath, forceRun, runMode, platform)
}
