import * as Assert from '../Assert/Assert.ts'
import * as TestWorkerRunTest from '../TestWorkerRunTest/TestWorkerRunTest.ts'

export const testWorkerRunTests = async (
  rpc: any,
  connectionId: number,
  absolutePath: string,
  forceRun: boolean,
  runMode: number,
  platform: string,
  runs: number,
  runCompletion?: () => Promise<unknown>,
) => {
  Assert.object(rpc)
  Assert.string(absolutePath)
  Assert.boolean(forceRun)
  Assert.string(platform)
  const retiredResources: { id: string; run: number }[] = []
  const testRunResults: any[] = []
  for (let i = 0; i < runs; i++) {
    const result = await TestWorkerRunTest.testWorkerRunTest(rpc, connectionId, absolutePath, forceRun, runMode, platform)
    if (Array.isArray(result)) {
      for (const id of result) retiredResources.push({ id, run: i + 1 })
    } else if (result?.performanceScenario) {
      testRunResults.push(result)
    }
    if (runCompletion) {
      await runCompletion()
    }
  }
  return { retiredResources, testRunResults }
}
