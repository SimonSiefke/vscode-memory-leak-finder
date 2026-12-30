import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import * as GetResultPath from '../GetResultPath/GetResultPath.ts'
import { isMemoryCityMeasure } from '../IsMemoryCityMeasure/IsMemoryCityMeasure.ts'
import { measureMemoryCity } from '../MeasureMemoryCity/MeasureMemoryCity.ts'
import * as MemoryLeakFinder from '../MemoryLeakFinder/MemoryLeakFinder.ts'
import * as MemoryLeakWorker from '../MemoryLeakWorker/MemoryLeakWorker.ts'
import { type RunContext, type TestRunsResult, getCompareContext, runTest } from '../RunContext/RunContext.ts'
import * as Timeout from '../Timeout/Timeout.ts'
import { type Workers, disposeWorker } from '../Workers/Workers.ts'

const WarmupRuns = 2

const getProcessType = ({ options }: RunContext): string => {
  return (
    options.inspectProcess ||
    (options.inspectExtensions && 'extension-host') ||
    (options.inspectSharedProcess && 'shared-process') ||
    (options.inspectPtyHost && 'pty-host') ||
    (options.inspectIntegratedBrowser && 'integrated-browser') ||
    (options.measureNode && 'node') ||
    'renderer'
  )
}

const getComparisonContext = (context: RunContext, testRunsResult: TestRunsResult | undefined) => {
  const { measure, runs } = context.options
  if (measure === 'retired-resource-owners' || measure === 'retiredResourceOwners') {
    return { processType: getProcessType(context), retiredResources: testRunsResult?.retiredResources, runs }
  }
  return getCompareContext(runs, testRunsResult)
}

const getMemoryWorkerOptions = (context: RunContext, workers: Workers, excludedTargetIds: readonly string[]) => {
  const { connectionId, launchOptions, options } = context
  return {
    attachedToPageTimeout: launchOptions.attachedToPageTimeout,
    connectionId,
    devtoolsWebSocketUrl: workers.devtoolsWebSocketUrl,
    electronWebSocketUrl: workers.webSocketUrl,
    excludedTargetIds,
    inspectExtensionsPort: options.inspectExtensionsPort,
    inspectPtyHostPort: options.inspectPtyHostPort,
    inspectSharedProcessPort: options.inspectSharedProcessPort,
    measureId: options.measure,
    pid: workers.pid,
    webSocketCompression: options.webSocketCompression,
  }
}

const captureAndCompare = async (context: RunContext, workers: Workers, test: FormattedPath, resultPath: string) => {
  const { connectionId, options } = context
  const { inspectIntegratedBrowser, inspectProcess, measureAfter, runs, timeoutBetween } = options
  const { memoryRpc } = workers
  let needsRelease = true
  let testRunsResult: TestRunsResult | undefined
  try {
    const prepared = await MemoryLeakFinder.prepare(memoryRpc, connectionId)
    if (measureAfter && (!(inspectIntegratedBrowser || inspectProcess) || prepared)) {
      await runTest(context, workers, test, WarmupRuns)
    }
    await MemoryLeakFinder.start(memoryRpc, connectionId)
    testRunsResult = await runTest(context, workers, test, runs, () => MemoryLeakFinder.runCompletion(memoryRpc, connectionId))
    if (timeoutBetween) {
      await Timeout.setTimeout(timeoutBetween)
    }
    // stop releases resources even when capture fails.
    needsRelease = false
    await MemoryLeakFinder.stop(memoryRpc, connectionId)
  } finally {
    if (needsRelease) {
      await MemoryLeakFinder.releaseResources(memoryRpc, connectionId)
    }
  }
  return MemoryLeakFinder.compare(memoryRpc, connectionId, getComparisonContext(context, testRunsResult), resultPath)
}

/** Runs a test that was already set up while measuring it, and returns whether it leaks. */
export const measureLeaks = async (
  context: RunContext,
  workers: Workers,
  test: FormattedPath,
  excludedTargetIds: readonly string[],
): Promise<boolean> => {
  const { options } = context
  const { inspectExtensions, inspectIntegratedBrowser, inspectProcess, inspectPtyHost, inspectSharedProcess, measureAfter, measureNode } =
    options
  const isMemoryCity = isMemoryCityMeasure(options.measure)
  // These targets may be created by the scenario itself. Attach before
  // preparing instrumentation, then warm up again if preparation needs it.
  if (measureAfter && (inspectIntegratedBrowser || inspectProcess || isMemoryCity)) {
    await runTest(context, workers, test, WarmupRuns)
  }
  const memoryWorkerOptions = getMemoryWorkerOptions(context, workers, excludedTargetIds)
  if (inspectIntegratedBrowser || inspectProcess || inspectExtensions) {
    if (inspectExtensions) {
      // Workspace setup can restart the extension host before measurement begins.
      await disposeWorker('memory', workers.memoryRpc)
    }
    workers.memoryRpc = await MemoryLeakWorker.startWorker({
      ...memoryWorkerOptions,
      inspectExtensions,
      inspectIntegratedBrowser,
      inspectProcess,
      inspectPtyHost,
      inspectSharedProcess,
      measureNode,
      testWorkerRpc: workers.testWorkerRpc,
    })
  }
  const resultPath = GetResultPath.getResultPath(test.dirent, options)
  if (isMemoryCity) {
    const rendererRpc = await MemoryLeakWorker.startWorker(memoryWorkerOptions)
    await measureMemoryCity(context, workers, test, rendererRpc, resultPath)
    return false
  }
  const result = await captureAndCompare(context, workers, test, resultPath)
  if (result.summary) {
    // TODO log it in cli or stdout worker
    console.log(result.summary)
  }
  return Boolean(result.isLeak)
}
