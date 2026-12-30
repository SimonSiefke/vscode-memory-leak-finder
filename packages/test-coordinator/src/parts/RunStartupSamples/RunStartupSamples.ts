import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import * as GetProxyTestFolderName from '../GetProxyTestFolderName/GetProxyTestFolderName.ts'
import * as GetResultPath from '../GetResultPath/GetResultPath.ts'
import * as JsonFile from '../JsonFile/JsonFile.ts'
import * as MemoryLeakFinder from '../MemoryLeakFinder/MemoryLeakFinder.ts'
import { reportTestFailure } from '../ReportTestFailure/ReportTestFailure.ts'
import { type RunContext, getCompareContext, runTest, setupTest } from '../RunContext/RunContext.ts'
import * as StartupMeasure from '../StartupMeasure/StartupMeasure.ts'
import * as TestWorkerEventType from '../TestWorkerEventType/TestWorkerEventType.ts'
import * as TestWorkerTeardownTest from '../TestWorkerTeardownTest/TestWorkerTearDownTest.ts'
import * as Time from '../Time/Time.ts'
import * as Timeout from '../Timeout/Timeout.ts'
import { type Workers, createEmptyWorkers, disposeWorkers, launchWorkers } from '../Workers/Workers.ts'

const measureSample = async (
  context: RunContext,
  workers: Workers,
  test: FormattedPath,
  startupRun: number,
  resultId: string,
): Promise<any> => {
  const { connectionId, options } = context
  const { runs, startupRuns, timeoutBetween } = options
  const { memoryRpc } = workers
  await MemoryLeakFinder.start(memoryRpc, connectionId)
  const testRunsResult = await runTest(context, workers, test, runs, () => MemoryLeakFinder.runCompletion(memoryRpc, connectionId))
  if (timeoutBetween) {
    await Timeout.setTimeout(timeoutBetween)
  }
  await MemoryLeakFinder.stop(memoryRpc, connectionId)
  const resultPath = GetResultPath.getResultPath(test.dirent, options).replace(/\.json$/, `.startup-${startupRun}.json`)
  await MemoryLeakFinder.compare(
    memoryRpc,
    connectionId,
    { ...getCompareContext(runs, testRunsResult), startupRun, startupRuns },
    resultPath,
  )
  const result = await JsonFile.readJson(resultPath)
  return result[resultId] ?? result
}

/**
 * Launches the app several times for each test and aggregates the measured samples.
 * Returns the workers of the last app, which the caller has to dispose.
 */
export const runStartupSamples = async (
  context: RunContext,
  tests: readonly FormattedPath[],
  measureInfo: StartupMeasure.StartupMeasureInfo,
): Promise<Workers> => {
  const { counts, initialStart, launchOptions, options } = context
  const { callback, enableProxy, startupRuns } = options
  let workers = createEmptyWorkers()
  for (const [i, test] of tests.entries()) {
    const { absolutePath, dirent, relativeDirname } = test
    const proxyTestFolderName = GetProxyTestFolderName.getProxyTestFolderName(absolutePath)
    const start = i === 0 ? initialStart : Time.now()
    await callback(TestWorkerEventType.TestRunning, absolutePath, relativeDirname, dirent, /* isFirst */ true)
    let wasOriginallySkipped = false
    try {
      const samples: any[] = []
      for (let startupRun = 1; startupRun <= startupRuns; startupRun++) {
        await disposeWorkers(workers)
        workers = createEmptyWorkers()
        workers = await launchWorkers({ ...launchOptions, proxyTestFolderName })
        if (enableProxy) {
          await workers.initializationWorkerRpc.invoke('Launch.setProxyTestFolderName', proxyTestFolderName)
        }
        const setupResult = await setupTest(context, workers, test)
        if (setupResult.error) {
          throw setupResult.error
        }
        wasOriginallySkipped = setupResult.wasOriginallySkipped
        if (setupResult.skipped) {
          continue
        }
        samples.push(await measureSample(context, workers, test, startupRun, measureInfo.resultId))
        await TestWorkerTeardownTest.testWorkerTearDownTest(workers.testWorkerRpc, context.connectionId, absolutePath)
      }
      const aggregateResult = StartupMeasure.getStartupMeasureAggregate(samples, measureInfo)
      await JsonFile.writeJson(GetResultPath.getResultPath(dirent, options), aggregateResult)
      console.log(aggregateResult.summary)
      const duration = Time.now() - start
      await callback(TestWorkerEventType.TestPassed, absolutePath, relativeDirname, dirent, duration, false, wasOriginallySkipped)
      counts.passed++
    } catch (error) {
      await reportTestFailure(context, test, error, start, wasOriginallySkipped)
    }
  }
  return workers
}
