import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import type { PrepareTestsAndAttachOptions } from '../PrepareTestsOrAttach/PrepareTestsOrAttach.ts'
import type { RunTestsWithCallbackOptions } from '../RunTestsOptions/RunTestsOptions.ts'
import type { Workers } from '../Workers/Workers.ts'
import * as TestWorkerRunTests from '../TestWorkerRunTests/TestWorkerRunTests.ts'
import * as TestWorkerSetupTest from '../TestWorkerSetupTest/TestWorkerSetupTest.ts'

export interface TestCounts {
  failed: number
  leaked: number
  passed: number
  skipped: number
  skippedFailed: number
}

/** Everything that stays the same while a list of tests runs. */
export interface RunContext {
  readonly connectionId: number
  readonly counts: TestCounts
  readonly initialStart: number
  readonly launchOptions: Omit<PrepareTestsAndAttachOptions, 'proxyTestFolderName'>
  readonly options: RunTestsWithCallbackOptions & { readonly inspectProcess: string }
}

export type TestRunsResult = Awaited<ReturnType<typeof TestWorkerRunTests.testWorkerRunTests>>

/** Only runs of performance scenarios have results that the measures need. */
export const getCompareContext = (runs: number, testRunsResult: TestRunsResult | undefined) => {
  return testRunsResult?.testRunResults.length ? { runs, testRunResults: testRunsResult.testRunResults } : { runs }
}

export const isForceRun = ({ options }: RunContext, { dirent }: FormattedPath): boolean => {
  return options.runSkippedTestsAnyway || dirent === `${options.filterValue}.js`
}

export const setupTest = (context: RunContext, workers: Workers, test: FormattedPath): Promise<any> => {
  const { allowCopilotAuthInCi, isGithubActions, runNetworkTestsAnyway, timeouts } = context.options
  return TestWorkerSetupTest.testWorkerSetupTest(
    workers.testWorkerRpc,
    context.connectionId,
    test.absolutePath,
    isForceRun(context, test),
    timeouts,
    isGithubActions,
    allowCopilotAuthInCi,
    runNetworkTestsAnyway,
  )
}

export const runTest = (
  context: RunContext,
  workers: Workers,
  test: FormattedPath,
  runs: number,
  runCompletion?: () => Promise<unknown>,
) => {
  const { platform, runMode } = context.options
  return TestWorkerRunTests.testWorkerRunTests(
    workers.testWorkerRpc,
    context.connectionId,
    test.absolutePath,
    isForceRun(context, test),
    runMode,
    platform,
    runs,
    runCompletion,
  )
}
