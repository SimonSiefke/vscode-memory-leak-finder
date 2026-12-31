import { join, normalize, resolve } from 'node:path'
import { CliArgumentError } from '../CliArgumentError/CliArgumentError.ts'
import * as CliFlags from '../CliFlags/CliFlags.ts'
import * as Ide from '../Ide/Ide.ts'
import * as IsWindows from '../IsWindows/IsWindows.ts'
import { normalizeArgv } from '../NormalizeArgv/NormalizeArgv.ts'
import { root } from '../Root/Root.ts'
import * as TestRunMode from '../TestRunMode/TestRunMode.ts'
import * as VsCodeVersion from '../VsCodeVersion/VsCodeVersion.ts'

const parseArgvNumber = (argv: readonly string[], name: string): number => {
  return Number.parseInt(argv[argv.lastIndexOf(name) + 1])
}

const parseArgvString = (argv: readonly string[], name: string): string => {
  const index = argv.lastIndexOf(name)
  const next = index + 1
  const value = argv[next]
  if (typeof value === 'string') {
    return value
  }
  return ''
}

interface ParsedVscodeVersion {
  readonly insidersCommit: string
  readonly vscodeVersion: string
}

type SubprocessRuntime = 'bun' | 'node'

const parseVscodeVersion = (defaultVersionValue: string, argv: readonly string[]): ParsedVscodeVersion => {
  if (argv.includes('--vscode-version')) {
    const vscodeVersionValue = parseArgvString(argv, '--vscode-version')
    if (vscodeVersionValue.startsWith('insiders:')) {
      const commitHash = vscodeVersionValue.slice('insiders:'.length)
      return {
        insidersCommit: commitHash,
        vscodeVersion: '',
      }
    }
    return {
      insidersCommit: '',
      vscodeVersion: vscodeVersionValue,
    }
  }
  if (defaultVersionValue.startsWith('insiders:')) {
    const commitHash = defaultVersionValue.slice('insiders:'.length)
    return {
      insidersCommit: commitHash,
      vscodeVersion: '',
    }
  }
  return {
    insidersCommit: '',
    vscodeVersion: defaultVersionValue,
  }
}

const parseWatch = (argv: readonly string[]): boolean => {
  return argv.includes('--watch')
}

const parseHeadless = (argv: readonly string[]): boolean => {
  return argv.includes('--headless')
}

const parseCheckLeaks = (argv: readonly string[]): boolean => {
  if (argv.includes('--check-leaks')) {
    return true
  }
  if (argv.includes('--measure')) {
    return true
  }
  return false
}

const parseRunSkippedTestsAnyway = (argv: readonly string[]): boolean => {
  return argv.includes('--run-skipped-tests-anyway')
}

const parseShowSkippedFailedTestDuration = (argv: readonly string[], env: NodeJS.ProcessEnv): boolean => {
  return argv.includes('--show-skipped-failed-test-duration') || Boolean(env.CI || env.GITHUB_ACTIONS)
}

const parseRunNetworkTestsAnyway = (argv: readonly string[]): boolean => {
  return argv.includes('--run-network-tests-anyway')
}

const parseAllowCopilotAuthInCi = (argv: readonly string[]): boolean => {
  return argv.includes('--allow-copilot-auth-in-ci')
}

const parseDownloadUserDataZipFileUrl = (argv: readonly string[]): string => {
  if (argv.includes('--download-user-data-zip-file-url')) {
    return parseArgvString(argv, '--download-user-data-zip-file-url')
  }
  return process.env.DOWNLOAD_USER_DATA_ZIP_FILE_URL || ''
}

const parseDownloadUserDataZipFileToken = (argv: readonly string[]): string => {
  if (argv.includes('--download-user-data-zip-file-token')) {
    return parseArgvString(argv, '--download-user-data-zip-file-token')
  }
  return process.env.DOWNLOAD_USER_DATA_ZIP_FILE_TOKEN || ''
}

const parseRecordVideo = (argv: readonly string[]): boolean => {
  return argv.includes('--record-video')
}

const parseDisableVscodeNodeModulesCache = (argv: readonly string[]): boolean => {
  return argv.includes('--disable-vscode-node-modules-cache')
}

const parseUseStableVscodeRepoPath = (argv: readonly string[]): boolean => {
  return argv.includes('--use-stable-vscode-repo-path')
}

const parseComputeVscodeNodeModulesCacheKey = (argv: readonly string[]): boolean => {
  return argv.includes('--compute-vscode-node-modules-cache-key')
}

const parseResolveVscodeCommitHash = (argv: readonly string[]): boolean => {
  return argv.includes('--resolve-vscode-commit-hash')
}

const parseVerbose = (argv: readonly string[]): boolean => {
  return argv.includes('--verbose')
}

const parseCompressVideo = (argv: readonly string[]): boolean => {
  return argv.includes('--compress-video')
}

const parseBuildVscodeMinified = (argv: readonly string[]): boolean => {
  return argv.includes('--build-vscode-minified')
}

const parseRuns = (argv: readonly string[]): number => {
  if (argv.includes('--runs')) {
    return parseArgvNumber(argv, '--runs')
  }
  return 1
}

const parseShard = (argv: readonly string[]): { readonly shardCount: number; readonly shardIndex: number } | undefined => {
  if (!argv.includes('--shard')) {
    return undefined
  }
  const value = parseArgvString(argv, '--shard')
  const match = /^(\d+)\/(\d+)$/.exec(value)
  if (!match) {
    throw new CliArgumentError('--shard must use the format <index>/<count>, for example --shard=1/2')
  }
  const shardIndex = Number.parseInt(match[1])
  const shardCount = Number.parseInt(match[2])
  if (
    !Number.isSafeInteger(shardIndex) ||
    !Number.isSafeInteger(shardCount) ||
    shardIndex < 1 ||
    shardCount < 1 ||
    shardIndex > shardCount
  ) {
    throw new CliArgumentError('--shard index and count must be positive integers, and index must not exceed count')
  }
  return {
    shardCount,
    shardIndex,
  }
}

const parseStartupRuns = (argv: readonly string[]): number => {
  if (argv.includes('--startup-runs')) {
    return parseArgvNumber(argv, '--startup-runs')
  }
  return 1
}

const parseCwd = (cwd: string, argv: readonly string[]): string => {
  if (argv.includes('--cwd')) {
    return parseArgvString(argv, '--cwd')
  }
  return join(root, 'packages/e2e')
}

const isWebsitesE2e = (cwd: string): boolean => {
  const relativeWebsitesE2ePath = join('packages', 'websites-e2e')
  return normalize(cwd) === relativeWebsitesE2ePath || resolve(cwd) === join(root, relativeWebsitesE2ePath)
}

const parseMeasure = (argv: readonly string[]): string => {
  if (argv.includes('--measure')) {
    return parseArgvString(argv, '--measure')
  }
  return 'event-listener-count'
}

const parseFilter = (argv: readonly string[]): string => {
  if (argv.includes('--only')) {
    const filterValue = parseArgvString(argv, '--only')
    if (filterValue.endsWith('.ts')) {
      return filterValue
    }
    // Replace dots with dashes for backwards compatibility
    return filterValue.replaceAll('.', '-')
  }
  return ''
}

const parseMeasureAfter = (argv: readonly string[]): boolean => {
  return argv.includes('--measure-after')
}

const parseMeasureNode = (argv: readonly string[]): boolean => {
  return argv.includes('--measure-node')
}

const parseMeasureNodeSubprocess = (argv: readonly string[]): boolean => {
  return argv.includes('--measure-node-subprocess')
}

const parseSubprocessRuntime = (argv: readonly string[]): SubprocessRuntime => {
  if (!argv.includes('--subprocess-runtime')) {
    return 'node'
  }
  const value = parseArgvString(argv, '--subprocess-runtime')
  if (value === 'bun' || value === 'node') {
    return value
  }
  throw new Error(`Expected --subprocess-runtime to be one of bun or node but received ${value || '<empty>'}`)
}

const isIpcMessageCountMeasure = (measure: string): boolean => {
  return measure === 'ipc-message-count' || measure === 'ipcMessageCount' || measure === 'ipcmessagecount'
}

const isFromStartMeasure = (measure: string): boolean => {
  return (
    measure === 'cpu-performance-counters-from-start' ||
    measure === 'cpuPerformanceCountersFromStart' ||
    measure === 'linux-process-tree-resources-from-start' ||
    measure === 'linuxProcessTreeResourcesFromStart'
  )
}

const parseProcessRootStrategy = (argv: readonly string[]): string => {
  if (argv.includes('--process-root-strategy')) {
    return parseArgvString(argv, '--process-root-strategy')
  }
  return 'launch-pid'
}

const parseTimeouts = (argv: readonly string[]): boolean => {
  if (argv.includes('--disable-timeouts')) {
    return false
  }
  return true
}

const parseTimeoutBetween = (argv: readonly string[]): number => {
  if (argv.includes('--timeout-between')) {
    return parseArgvNumber(argv, '--timeout-between')
  }
  return 0
}

const parseRequireGrowthPerRun = (argv: readonly string[]): boolean => {
  return argv.includes('--require-growth-per-run')
}

const parseRestartBetween = (argv: readonly string[]): boolean => {
  return argv.includes('--restart-between')
}

const parseRunMode = (argv: readonly string[]): number => {
  const runMode = argv.includes('--run-mode') ? parseArgvString(argv, '--run-mode') : 'auto'
  switch (runMode) {
    case 'import':
      return TestRunMode.Import
    case 'vm':
      return TestRunMode.Vm
    default:
      return TestRunMode.Auto
  }
}

const parseIde = (argv: readonly string[]): string => {
  if (argv.includes('--ide')) {
    return parseArgvString(argv, '--ide')
  }
  return Ide.VsCode
}

const parseVscodePath = (argv: readonly string[]): string => {
  if (argv.includes('--vscode-path')) {
    return parseArgvString(argv, '--vscode-path')
  }
  return ''
}

const parseCommit = (argv: readonly string[]): string => {
  if (argv.includes('--commit')) {
    return parseArgvString(argv, '--commit')
  }
  return ''
}

const parseInsidersCommit = (parsedVersion: ParsedVscodeVersion, argv: readonly string[]): string => {
  if (argv.includes('--insiders-commit')) {
    return parseArgvString(argv, '--insiders-commit')
  }
  return parsedVersion.insidersCommit
}

const parseSetupOnly = (argv: readonly string[]): boolean => {
  return argv.includes('--setup-only')
}

const parseLogin = (argv: readonly string[]): boolean => {
  return argv.includes('--login')
}

const parseWorkers = (argv: readonly string[]): boolean => {
  return argv.includes('--workers')
}

const parseContinueValue = (argv: readonly string[]): string => {
  if (argv.includes('--continue')) {
    return parseArgvString(argv, '--continue')
  }
  return ''
}

const parseInspectSharedProcess = (argv: readonly string[]): boolean => {
  return argv.includes('--inspect-shared-process')
}

const parseInspectExtensions = (argv: readonly string[]): boolean => {
  return argv.includes('--inspect-extensions')
}

const parseInspectPtyHost = (argv: readonly string[]): boolean => {
  return argv.includes('--inspect-ptyhost')
}

const parseInspectIntegratedBrowser = (argv: readonly string[]): boolean => {
  return argv.includes('--inspect-integrated-browser')
}

const parseInspectProcess = (argv: readonly string[]): string => {
  if (argv.includes('--inspect-process')) {
    return parseArgvString(argv, '--inspect-process')
  }
  return ''
}

const parseEnableExtensions = (argv: readonly string[]): boolean => {
  return argv.includes('--enable-extensions')
}

const parseInspectPtyHostPort = (argv: readonly string[]): number => {
  if (argv.includes('--inspect-ptyhost-port')) {
    return parseArgvNumber(argv, '--inspect-ptyhost-port')
  }
  return 5877
}

const parseInspectSharedProcessPort = (argv: readonly string[]): number => {
  if (argv.includes('--inspect-shared-process-port')) {
    return parseArgvNumber(argv, '--inspect-shared-process-port')
  }
  return 5879
}

const parseInspectExtensionsPort = (argv: readonly string[]): number => {
  if (argv.includes('--inspect-extensions-port')) {
    return parseArgvNumber(argv, '--inspect-extensions-port')
  }
  return 5870
}

const parseEnableProxy = (argv: readonly string[]): boolean => {
  return argv.includes('--enable-proxy') || argv.includes('--use-proxy-mock')
}

const parseUseProxyMock = (argv: readonly string[]): boolean => {
  return argv.includes('--use-proxy-mock')
}

const parseConvertRequestsToMocks = (argv: readonly string[]): boolean => {
  return argv.includes('--convert-requests-to-mocks')
}

const parseCreateAllMockDataZip = (argv: readonly string[]): boolean => {
  return argv.includes('--create-all-mock-data-zip')
}

const parseBisect = (argv: readonly string[]): boolean => {
  return argv.includes('--bisect')
}

const parseScreencastQuality = (argv: readonly string[]): number => {
  if (argv.includes('--screencast-quality')) {
    return parseArgvNumber(argv, '--screencast-quality')
  }
  return 95
}

const parseClearExtensions = (argv: readonly string[]): boolean => {
  return argv.includes('--clear-extensions')
}

const parseColor = (argv: readonly string[]): boolean => {
  if (argv.includes('--color')) {
    return parseArgvString(argv, '--color') !== 'false'
  }
  return true
}

const parseUpdateUrl = (argv: readonly string[]): string => {
  if (argv.includes('--update-url')) {
    return parseArgvString(argv, '--update-url')
  }
  return 'https://update.code.visualstudio.com'
}

const parsePlatform = (platform: string, argv: readonly string[]): string => {
  if (argv.includes('--platform')) {
    return parseArgvString(argv, '--platform')
  }
  return platform
}

const parsePageObjectPath = (argv: readonly string[]): string => {
  if (argv.includes('--page-object-path')) {
    return parseArgvString(argv, '--page-object-path')
  }
  return ''
}

const parseTrackFunctions = (argv: readonly string[]): boolean => {
  const measure = parseMeasure(argv)
  return (
    argv.includes('--track-functions') ||
    measure === 'tracked-functions' ||
    measure === 'trackedAllocationBytes' ||
    measure === 'tracked-allocation-bytes' ||
    measure === 'tracked-allocations' ||
    measure === 'trackedAllocations' ||
    measure === 'tracked-allocations-from-start' ||
    measure === 'trackedAllocationsFromStart' ||
    measure === 'tracked-allocations-with-stack-traces' ||
    measure === 'trackedAllocationsWithStackTraces' ||
    measure === 'tracked-allocation-leaks' ||
    measure === 'trackedAllocationLeaks' ||
    measure === 'tracked-allocation-performance' ||
    measure === 'trackedAllocationPerformance' ||
    measure === 'tracked-allocation-timeline' ||
    measure === 'trackedAllocationTimeline' ||
    measure === 'active-interval-count' ||
    measure === 'activeIntervalCount' ||
    measure === 'active-timeout-count' ||
    measure === 'activeTimeoutCount' ||
    measure === 'tracked-timeouts' ||
    measure === 'trackedTimeouts'
  )
}

const parseOpenDevtools = (argv: readonly string[]): boolean => {
  return argv.includes('--open-devtools')
}

/**
 * CDP connections to VS Code are local, so compressing every message (including
 * heap snapshot chunks) only costs CPU on both ends. Off unless asked for.
 */
const parseWebSocketCompression = (argv: readonly string[]): boolean => {
  return argv.includes('--enable-websocket-compression')
}

const parseResolveExtensionSourceMaps = (argv: readonly string[]): boolean => {
  return argv.includes('--resolve-extension-source-maps')
}

export const parseArgv = (processPlatform: string, arch: string, rawArgv: readonly string[], env: NodeJS.ProcessEnv = process.env) => {
  const argv = normalizeArgv(rawArgv, CliFlags.cliFlags)
  const platform = parsePlatform(processPlatform, argv)
  const pageObjectPath = parsePageObjectPath(argv)
  const parsedVersion = parseVscodeVersion(VsCodeVersion.vscodeVersion, argv)
  const bisect = parseBisect(argv)
  const buildVscodeMinified = parseBuildVscodeMinified(argv)
  const checkLeaks = parseCheckLeaks(argv)
  const clearExtensions = parseClearExtensions(argv)
  const color = parseColor(argv)
  const commit = parseCommit(argv)
  const convertRequestsToMocks = parseConvertRequestsToMocks(argv)
  const createAllMockDataZip = parseCreateAllMockDataZip(argv)
  const continueValue = parseContinueValue(argv)
  const cwd = parseCwd(process.cwd(), argv)
  const computeVscodeNodeModulesCacheKey = parseComputeVscodeNodeModulesCacheKey(argv)
  const resolveVscodeCommitHash = parseResolveVscodeCommitHash(argv)
  const disableVscodeNodeModulesCache = parseDisableVscodeNodeModulesCache(argv)
  const useStableVscodeRepoPath = parseUseStableVscodeRepoPath(argv)
  const downloadUserDataZipFileToken = parseDownloadUserDataZipFileToken(argv)
  const downloadUserDataZipFileUrl = parseDownloadUserDataZipFileUrl(argv)
  const measure = parseMeasure(argv)
  const memoryCity = measure === 'memory-city' || measure === 'memoryCity'
  const enableExtensions = parseEnableExtensions(argv) || memoryCity
  const launchAgentWindow = argv.includes('--launch-agent-window')
  const enableProxy = parseEnableProxy(argv)
  const filter = parseFilter(argv)
  const headless = parseHeadless(argv)
  const ide = parseIde(argv)
  if (launchAgentWindow && ide !== Ide.VsCode) {
    throw new CliArgumentError('--launch-agent-window is only supported for VS Code')
  }
  const ideVersion = ''
  const insidersCommit = parseInsidersCommit(parsedVersion, argv)
  const inspectExtensions = parseInspectExtensions(argv) || memoryCity
  const inspectExtensionsPort = parseInspectExtensionsPort(argv)
  const inspectIntegratedBrowser = parseInspectIntegratedBrowser(argv)
  const inspectProcess = parseInspectProcess(argv)
  const inspectPtyHost = parseInspectPtyHost(argv)
  const inspectPtyHostPort = parseInspectPtyHostPort(argv)
  const inspectSharedProcess = parseInspectSharedProcess(argv)
  const inspectSharedProcessPort = parseInspectSharedProcessPort(argv)
  const measureAfter = parseMeasureAfter(argv)
  const measureNode = parseMeasureNode(argv)
  const measureNodeSubprocess = parseMeasureNodeSubprocess(argv)
  if (checkLeaks && isWebsitesE2e(cwd) && !inspectIntegratedBrowser) {
    throw new CliArgumentError('websites-e2e test measures can only be run with --inspect-integrated-browser')
  }
  if (isIpcMessageCountMeasure(measure) && !measureNode) {
    throw new CliArgumentError('--measure ipc-message-count requires --measure-node')
  }
  if (inspectIntegratedBrowser && (measureNode || inspectSharedProcess || inspectExtensions || inspectPtyHost || inspectProcess)) {
    throw new CliArgumentError(
      '--inspect-integrated-browser cannot be combined with --measure-node, --inspect-shared-process, --inspect-extensions, --inspect-ptyhost, or --inspect-process',
    )
  }
  const processRootStrategy = parseProcessRootStrategy(argv)
  const recordVideo = parseRecordVideo(argv)
  const compressVideo = parseCompressVideo(argv)
  const requireGrowthPerRun = parseRequireGrowthPerRun(argv)
  const restartBetween = parseRestartBetween(argv)
  const runMode = parseRunMode(argv)
  const runs = parseRuns(argv)
  const shard = parseShard(argv)
  const startupRuns = parseStartupRuns(argv)
  if (startupRuns > 1 && !isFromStartMeasure(measure)) {
    throw new CliArgumentError('--startup-runs can only be used with a from-start measure')
  }
  const runSkippedTestsAnyway = parseRunSkippedTestsAnyway(argv)
  const subprocessRuntime = parseSubprocessRuntime(argv)
  const showSkippedFailedTestDuration = parseShowSkippedFailedTestDuration(argv, env)
  const runNetworkTestsAnyway = parseRunNetworkTestsAnyway(argv)
  const allowCopilotAuthInCi = parseAllowCopilotAuthInCi(argv)
  const screencastQuality = parseScreencastQuality(argv)
  const setupOnly = parseSetupOnly(argv)
  const login = parseLogin(argv)
  const timeoutBetween = parseTimeoutBetween(argv)
  const timeouts = parseTimeouts(argv)
  const trackFunctions = parseTrackFunctions(argv)
  const openDevtools = parseOpenDevtools(argv)
  const webSocketCompression = parseWebSocketCompression(argv)
  const resolveExtensionSourceMaps = parseResolveExtensionSourceMaps(argv)
  const useProxyMock = parseUseProxyMock(argv)
  const updateUrl = parseUpdateUrl(argv)
  const verbose = parseVerbose(argv)
  const vscodePath = parseVscodePath(argv)
  const { vscodeVersion } = parsedVersion
  const watch = parseWatch(argv)
  const workers = parseWorkers(argv)
  const isWindows = IsWindows.isWindows(processPlatform)
  return {
    allowCopilotAuthInCi,
    arch,
    bisect,
    buildVscodeMinified,
    checkLeaks,
    clearExtensions,
    color,
    commit,
    compressVideo,
    computeVscodeNodeModulesCacheKey,
    continueValue,
    convertRequestsToMocks,
    createAllMockDataZip,
    cwd,
    disableVscodeNodeModulesCache,
    downloadUserDataZipFileToken,
    downloadUserDataZipFileUrl,
    enableExtensions,
    enableProxy,
    launchAgentWindow,
    filter,
    headless,
    ide,
    ideVersion,
    insidersCommit,
    inspectExtensions,
    inspectExtensionsPort,
    inspectIntegratedBrowser,
    inspectProcess,
    inspectPtyHost,
    inspectPtyHostPort,
    inspectSharedProcess,
    inspectSharedProcessPort,
    isWindows,
    login,
    measure,
    measureAfter,
    measureNode,
    measureNodeSubprocess,
    openDevtools,
    webSocketCompression,
    pageObjectPath,
    platform,
    processRootStrategy,
    recordVideo,
    requireGrowthPerRun,
    resolveExtensionSourceMaps,
    resolveVscodeCommitHash,
    restartBetween,
    runMode,
    runNetworkTestsAnyway,
    runs,
    runSkippedTestsAnyway,
    showSkippedFailedTestDuration,
    screencastQuality,
    setupOnly,
    subprocessRuntime,
    startupRuns,
    timeoutBetween,
    timeouts,
    trackFunctions,
    updateUrl,
    useProxyMock,
    useStableVscodeRepoPath,
    verbose,
    vscodePath,
    vscodeVersion,
    watch,
    workers,
    ...(shard || {}),
  }
}
