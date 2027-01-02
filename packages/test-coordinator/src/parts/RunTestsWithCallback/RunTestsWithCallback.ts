import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import type { RunContext, TestCounts } from '../RunContext/RunContext.ts'
import type { RunTestsWithCallbackOptions } from '../RunTestsOptions/RunTestsOptions.ts'
import type { RunTestsResult } from '../RunTestsResult/RunTestsResult.ts'
import * as AgentsFixtures from '../AgentsFixtures/AgentsFixtures.ts'
import * as Assert from '../Assert/Assert.ts'
import { doLogin } from '../DoLogin/DoLogin.ts'
import * as GetPageObjectPath from '../GetPageObjectPath/GetPageObjectPath.ts'
import * as GetPrettyError from '../GetPrettyError/GetPrettyError.ts'
import * as GetTestToRun from '../GetTestToRun/GetTestsToRun.ts'
import * as Id from '../Id/Id.ts'
import * as Ide from '../Ide/Ide.ts'
import * as PrepareTrackedVscode from '../PrepareTrackedVscode/PrepareTrackedVscode.ts'
import { runStartupSamples } from '../RunStartupSamples/RunStartupSamples.ts'
import { runTestsInApp } from '../RunTestsInApp/RunTestsInApp.ts'
import * as SetupOnly from '../SetupOnly/SetupOnly.ts'
import * as ShouldShowInitializingMessage from '../ShouldShowInitializingMessage/ShouldShowInitializingMessage.ts'
import * as StartupMeasure from '../StartupMeasure/StartupMeasure.ts'
import * as TestWorkerEventType from '../TestWorkerEventType/TestWorkerEventType.ts'
import * as Time from '../Time/Time.ts'
import * as TimeoutConstants from '../TimeoutConstants/TimeoutConstants.ts'
import * as VideoRecording from '../VideoRecording/VideoRecording.ts'
import { disposeWorkers } from '../Workers/Workers.ts'

const validateOptions = (options: RunContext['options']): void => {
  Assert.string(options.root)
  Assert.string(options.cwd)
  Assert.string(options.filterValue)
  Assert.boolean(options.headlessMode)
  Assert.boolean(options.buildVscodeMinified)
  Assert.boolean(options.color)
  Assert.boolean(options.checkLeaks)
  Assert.boolean(options.recordVideo)
  Assert.number(options.runs)
  Assert.string(options.measure)
  Assert.boolean(options.measureAfter)
  Assert.boolean(options.measureNode)
  Assert.boolean(options.inspectIntegratedBrowser)
  Assert.string(options.inspectProcess)
  Assert.boolean(options.timeouts)
  Assert.number(options.timeoutBetween)
  Assert.number(options.runMode)
  Assert.boolean(options.restartBetween)
  Assert.string(options.ide)
  Assert.string(options.ideVersion)
  Assert.boolean(options.setupOnly)
  Assert.boolean(options.login)
  Assert.boolean(options.enableExtensions)
  Assert.number(options.shardCount)
  Assert.number(options.shardIndex)
  Assert.number(options.startupRuns)
}

const createCounts = (): TestCounts => ({
  failed: 0,
  leaked: 0,
  passed: 0,
  skipped: 0,
  skippedFailed: 0,
})

const createResult = (counts: TestCounts, filterValue: string, total: number, duration: number): RunTestsResult => ({
  ...counts,
  duration,
  filterValue,
  total,
  type: 'success',
})

const prepareTrackedVscode = async (options: RunTestsWithCallbackOptions): Promise<string> => {
  if (!options.trackFunctions || options.ide !== Ide.VsCode) {
    return ''
  }
  const { arch, buildVscodeMinified, commit, insidersCommit, measure, platform, updateUrl, vscodePath, vscodeVersion } = options
  return PrepareTrackedVscode.prepareTrackedVscode({
    arch,
    buildVscodeMinified,
    commit,
    insidersCommit,
    measureId: measure,
    platform,
    updateUrl,
    vscodePath,
    vscodeVersion,
  })
}

const reportSkippedTests = async (
  tests: readonly FormattedPath[],
  options: RunTestsWithCallbackOptions,
  counts: TestCounts,
): Promise<void> => {
  for (const test of tests) {
    const { absolutePath, dirent, relativeDirname } = test
    await options.callback(TestWorkerEventType.TestRunning, absolutePath, relativeDirname, dirent, /* isFirst */ true)
    await options.callback(TestWorkerEventType.TestSkipped, absolutePath, relativeDirname, dirent, 0)
    counts.skipped++
  }
}

const runTests = async (options: RunContext['options']): Promise<RunTestsResult> => {
  validateOptions(options)
  const { callback, commit, continueValue, cwd, filterValue, getTimeStamp, measure, recordVideo, root, setupOnly, startupRuns } = options
  const counts = createCounts()

  // TODO for each connection id, launch all needed workers
  // when a new connection id comes in, dispose them (even while running)
  // Then recreate the workers, ensuring a clean state
  const connectionId = Id.create()
  const connectionOptions = {
    ...options,
    attachedToPageTimeout: TimeoutConstants.AttachToPage,
    connectionId,
    idleTimeout: TimeoutConstants.Idle,
  }
  const pageObjectPath = GetPageObjectPath.getPageObjectPath(options.pageObjectPath)

  if (setupOnly && commit) {
    await SetupOnly.setupOnly(options)
    return createResult(counts, filterValue, 0, 0)
  }
  if (options.login) {
    return doLogin({ ...connectionOptions, pageObjectPathResolved: pageObjectPath, proxyTestFolderName: '' })
  }

  const tests = await GetTestToRun.getTestsToRun(root, cwd, filterValue, continueValue, options.shardIndex, options.shardCount)
  const total = tests.length
  if (total === 0) {
    return createResult(counts, filterValue, total, 0)
  }

  const initialStart = Time.now()
  const showInitializingMessage = await ShouldShowInitializingMessage.shouldShowInitializingMessage(options)
  if (showInitializingMessage) {
    await callback(TestWorkerEventType.HandleInitializing)
  }
  const preparedVscodePath = await prepareTrackedVscode(options)

  const runnableTests = tests.filter((test) => !AgentsFixtures.isIncompatible(test, options))
  const incompatibleTests = tests.filter((test) => AgentsFixtures.isIncompatible(test, options))
  let testStart = getTimeStamp()
  const startTests = async (): Promise<void> => {
    if (showInitializingMessage) {
      await callback(TestWorkerEventType.HandleInitialized, getTimeStamp() - initialStart)
    }
    testStart = getTimeStamp()
    await callback(TestWorkerEventType.TestsStarting, total)
    await reportSkippedTests(incompatibleTests, options, counts)
  }
  const context: RunContext = {
    connectionId,
    counts,
    initialStart,
    launchOptions: { ...connectionOptions, measureId: measure, pageObjectPath, preparedVscodePath },
    options,
  }

  const startupMeasureInfo = StartupMeasure.getStartupMeasureInfo(measure)
  if (startupMeasureInfo && startupRuns > 1) {
    await startTests()
    const workers = await runStartupSamples(context, runnableTests, startupMeasureInfo)
    const duration = Time.now() - testStart
    await disposeWorkers(workers)
    return createResult(counts, filterValue, total, duration)
  }

  // Launching the first app downloads VS Code when it is missing, which is part of the initialization
  const isInitializedByLaunch = showInitializingMessage && runnableTests.length > 0
  if (!isInitializedByLaunch) {
    await startTests()
  }
  const workers = await runTestsInApp(context, runnableTests, isInitializedByLaunch ? startTests : undefined)
  const duration = Time.now() - testStart
  if (recordVideo && runnableTests.length > 0) {
    await VideoRecording.finalize(workers.videoRpc)
  }
  // TODO when in watch mode, dispose all workers except initialization worker to keep the application running
  await disposeWorkers(workers)
  return createResult(counts, filterValue, total, duration)
}

export const runTestsWithCallback = async (options: RunTestsWithCallbackOptions): Promise<RunTestsResult> => {
  const { inspectProcess = '', shardCount = 1, shardIndex = 1 } = options
  try {
    return await runTests({ ...options, inspectProcess, shardCount, shardIndex })
  } catch (error) {
    const prettyError = await GetPrettyError.getPrettyError(error, options.color, options.root)
    return {
      prettyError,
      type: 'error',
    }
  }
}
