import * as ImportTest from '../ImportTest/ImportTest.ts'
import * as TestStage from '../TestStage/TestStage.ts'

export const runTest = async (pageObject: any, file: string, forceRun: boolean) => {
  const module = await ImportTest.importTest(file)
  const wasOriginallySkipped = module.skip
  if (module.skip && !forceRun) {
    return { skipped: true, wasOriginallySkipped }
  }
  const retiredResources = await TestStage.run(module, pageObject)
  return { skipped: false, wasOriginallySkipped, retiredResources }
}
