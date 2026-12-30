import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import * as AgentsFixtures from '../AgentsFixtures/AgentsFixtures.ts'
import * as BrowserPageTargets from '../BrowserPageTargets/BrowserPageTargets.ts'
import { emptyRpc } from '../EmptyRpc/EmptyRpc.ts'
import * as GetProxyTestFolderName from '../GetProxyTestFolderName/GetProxyTestFolderName.ts'
import { measureLeaks } from '../MeasureLeaks/MeasureLeaks.ts'
import { reportTestFailure } from '../ReportTestFailure/ReportTestFailure.ts'
import { type RunContext, runTest, setupTest } from '../RunContext/RunContext.ts'
import * as TestWorkerEventType from '../TestWorkerEventType/TestWorkerEventType.ts'
import * as TestWorkerTeardownTest from '../TestWorkerTeardownTest/TestWorkerTearDownTest.ts'
import * as Time from '../Time/Time.ts'
import * as VideoRecording from '../VideoRecording/VideoRecording.ts'
import { type Workers, createEmptyWorkers, disposeWorkers, launchWorkers } from '../Workers/Workers.ts'

interface TestState {
  wasOriginallySkipped: boolean
}

const getErrorMessage = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return String(error)
}

const runSingleTest = async (
  context: RunContext,
  workers: Workers,
  test: FormattedPath,
  start: number,
  state: TestState,
): Promise<void> => {
  const { connectionId, counts, options } = context
  const { callback, checkLeaks, inspectIntegratedBrowser, inspectProcess, recordVideo, runs, webSocketCompression } = options
  const { absolutePath, dirent, relativeDirname } = test
  if ((inspectIntegratedBrowser || inspectProcess) && workers.memoryRpc !== emptyRpc) {
    await workers.memoryRpc.dispose()
    workers.memoryRpc = emptyRpc
  }
  const excludedTargetIds =
    checkLeaks && inspectIntegratedBrowser
      ? await BrowserPageTargets.getBrowserPageTargetIds(workers.devtoolsWebSocketUrl, webSocketCompression)
      : []
  const setupResult = await setupTest(context, workers, test)
  state.wasOriginallySkipped = setupResult.wasOriginallySkipped
  // Check if setup failed and we have error information
  if (setupResult.error) {
    throw setupResult.error
  }
  if (recordVideo) {
    await VideoRecording.addChapter(workers.videoRpc, dirent, start)
  }
  if (setupResult.skipped) {
    counts.skipped++
    await callback(TestWorkerEventType.TestSkipped, absolutePath, relativeDirname, dirent, Time.now() - start)
    return
  }
  let isLeak = false
  if (checkLeaks) {
    isLeak = await measureLeaks(context, workers, test, excludedTargetIds)
    if (isLeak) {
      counts.leaked++
    }
  } else {
    await runTest(context, workers, test, runs)
  }
  await TestWorkerTeardownTest.testWorkerTearDownTest(workers.testWorkerRpc, connectionId, absolutePath)
  const duration = Time.now() - start
  await callback(TestWorkerEventType.TestPassed, absolutePath, relativeDirname, dirent, duration, isLeak, state.wasOriginallySkipped)
  if (!isLeak) {
    counts.passed++
  }
}

/**
 * Runs tests one after another, sharing one app between them where possible.
 * Returns the workers of the last app, which the caller has to dispose.
 */
export const runTestsInApp = async (context: RunContext, tests: readonly FormattedPath[]): Promise<Workers> => {
  const { initialStart, launchOptions, options } = context
  const { callback, cwd, enableProxy, recordVideo, restartBetween } = options
  let workers = createEmptyWorkers()
  let restartAfterFailure = false
  let activeFixture = ''
  let previousHadScenarioSettings = false
  for (const [i, test] of tests.entries()) {
    const { absolutePath, dirent, relativeDirname } = test
    const proxyTestFolderName = GetProxyTestFolderName.getProxyTestFolderName(absolutePath)
    await callback(TestWorkerEventType.TestRunning, absolutePath, relativeDirname, dirent, /* isFirst */ true)
    const fixture = AgentsFixtures.getLaunchFixture(proxyTestFolderName, options)
    // Startup-only settings must not carry into the next scenario when the suite normally reuses a window.
    const hasScenarioSettings = existsSync(join(cwd, 'fixtures', proxyTestFolderName, 'settings.json'))
    const needsSettingsRestart = hasScenarioSettings || previousHadScenarioSettings
    previousHadScenarioSettings = hasScenarioSettings
    if (i === 0 || restartBetween || restartAfterFailure || needsSettingsRestart || fixture !== activeFixture) {
      if (i > 0 && recordVideo) {
        await VideoRecording.finalize(workers.videoRpc, `part-${i}`)
      }
      await disposeWorkers(workers)
      workers = await launchWorkers({ ...launchOptions, proxyTestFolderName })
      restartAfterFailure = false
      activeFixture = fixture
    }
    if (enableProxy) {
      await workers.initializationWorkerRpc.invoke('Launch.setProxyTestFolderName', proxyTestFolderName)
    }
    const start = i === 0 ? initialStart : Time.now()
    const state: TestState = { wasOriginallySkipped: false }
    try {
      await runSingleTest(context, workers, test, start, state)
    } catch (error) {
      await reportTestFailure(context, test, error, start, state.wasOriginallySkipped)
      if (getErrorMessage(error).includes('Application crashed: target crashed')) {
        break
      }
      // A failed setup or teardown can leave a debugger running, a dialog open,
      // or a dead renderer. Keep its failure, but isolate the next scenario.
      restartAfterFailure = true
    }
  }
  return workers
}
