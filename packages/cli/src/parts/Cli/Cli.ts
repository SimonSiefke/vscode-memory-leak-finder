import * as CliFlags from '../CliFlags/CliFlags.ts'
import * as CommandMap from '../CommandMap/CommandMap.ts'
import * as CommandMapRef from '../CommandMapRef/CommandMapRef.ts'
import * as CreateAllMockDataZip from '../CreateAllMockDataZip/CreateAllMockDataZip.ts'
import { getHelpMessage } from '../GetHelpMessage/GetHelpMessage.ts'
import * as InitialStart from '../InitialStart/InitialStart.ts'
import * as IsWindows from '../IsWindows/IsWindows.ts'
import { normalizeArgv } from '../NormalizeArgv/NormalizeArgv.ts'
import * as ParseArgv from '../ParseArgv/ParseArgv.ts'
import * as StdinDataState from '../StdinDataState/StdinDataState.ts'
import * as StdoutWorker from '../StdoutWorker/StdoutWorker.ts'
import * as Stdout from '../Stdout/Stdout.ts'

const isDuplicateCodeMeasure = (argv: readonly string[]): boolean => {
  const index = argv.findLastIndex((argument) => argument === '--measure' || argument.startsWith('--measure='))
  return argv[index] === '--measure=duplicate-code' || (argv[index] === '--measure' && argv[index + 1] === 'duplicate-code')
}

export const run = async (platform: string, arch: string, rawArgv: readonly string[], env: NodeJS.ProcessEnv): Promise<void> => {
  // Print help before validating other options, starting workers or downloading VS Code.
  if (rawArgv.includes('--help') || rawArgv.includes('-h')) {
    process.stdout.write(getHelpMessage())
    return
  }
  if (rawArgv[0] === 'compare-snapshots') {
    const { compareSnapshots } = await import('../CompareSnapshots/CompareSnapshots.ts')
    await compareSnapshots(rawArgv.slice(1))
    return
  }
  if (isDuplicateCodeMeasure(rawArgv)) {
    const argv = normalizeArgv(rawArgv, CliFlags.duplicateCodeFlags)
    const { measureDuplicateCode } = await import('../MeasureDuplicateCode/MeasureDuplicateCode.ts')
    await measureDuplicateCode(argv)
    return
  }
  // Check the command line before starting any worker.
  const argv = normalizeArgv(rawArgv, CliFlags.cliFlags)
  await StdoutWorker.initialize()
  Object.assign(CommandMapRef.commandMapRef, CommandMap.commandMap)
  if (argv.includes('--create-all-mock-data-zip')) {
    await CreateAllMockDataZip.createAllMockDataZip()
    return
  }
  const options = ParseArgv.parseArgv(platform, arch, argv, env)
  Stdout.setColorEnabled(options.color)

  // Parse isGithubActions once at startup
  const isGithubActions = Boolean(env.GITHUB_ACTIONS)
  const isWindows = IsWindows.isWindows(platform)

  StdinDataState.setState({
    ...StdinDataState.getState(),
    arch: options.arch,
    bisect: options.bisect,
    buildVscodeMinified: options.buildVscodeMinified,
    checkLeaks: options.checkLeaks,
    color: options.color,
    // @ts-expect-error
    commit: options.commit,
    continueValue: options.continueValue,
    cwd: options.cwd,
    enableExtensions: options.enableExtensions,
    launchAgentWindow: options.launchAgentWindow,
    enableProxy: options.enableProxy,
    useProxyMock: options.useProxyMock,
    headless: options.headless,
    ide: options.ide,
    ideVersion: options.ideVersion,
    insidersCommit: options.insidersCommit,
    inspectExtensions: options.inspectExtensions,
    inspectExtensionsPort: options.inspectExtensionsPort,
    inspectIntegratedBrowser: options.inspectIntegratedBrowser,
    inspectProcess: options.inspectProcess,
    inspectPtyHost: options.inspectPtyHost,
    inspectPtyHostPort: options.inspectPtyHostPort,
    inspectSharedProcess: options.inspectSharedProcess,
    inspectSharedProcessPort: options.inspectSharedProcessPort,
    isGithubActions,
    isWindows,
    measure: options.measure,
    measureAfter: options.measureAfter,
    measureNode: options.measureNode,
    measureNodeSubprocess: options.measureNodeSubprocess,
    pageObjectPath: options.pageObjectPath,
    platform: options.platform,
    processRootStrategy: options.processRootStrategy,
    recordVideo: options.recordVideo,
    requireGrowthPerRun: options.requireGrowthPerRun,
    restartBetween: options.restartBetween,
    runMode: options.runMode,
    runNetworkTestsAnyway: options.runNetworkTestsAnyway,
    runs: options.runs,
    runSkippedTestsAnyway: options.runSkippedTestsAnyway,
    showSkippedFailedTestDuration: options.showSkippedFailedTestDuration,
    shardCount: options.shardCount,
    shardIndex: options.shardIndex,
    startupRuns: options.startupRuns,
    setupOnly: options.setupOnly,
    subprocessRuntime: options.subprocessRuntime,
    timeoutBetween: options.timeoutBetween,
    timeouts: options.timeouts,
    trackFunctions: options.trackFunctions,
    value: options.filter,
    vscodePath: options.vscodePath,
    vscodeVersion: options.vscodeVersion,
    watch: options.watch,
    workers: options.workers,
  })
  return InitialStart.initialStart({ ...options, isGithubActions })
}
