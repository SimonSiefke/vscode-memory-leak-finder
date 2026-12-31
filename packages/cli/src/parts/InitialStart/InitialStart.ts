import type * as ParseArgv from '../ParseArgv/ParseArgv.ts'
import * as ComputeVscodeNodeModulesCacheKeyFromCommit from '../ComputeVscodeNodeModulesCacheKeyFromCommit/ComputeVscodeNodeModulesCacheKeyFromCommit.ts'
import * as ConvertProxyRequestsToMocks from '../ConvertProxyRequestsToMocks/ConvertProxyRequestsToMocks.ts'
import * as ResolveVscodeCommitHashFromCommit from '../ResolveVscodeCommitHashFromCommit/ResolveVscodeCommitHashFromCommit.ts'
import * as SpecialStdin from '../SpecialStdin/SpecialStdin.ts'
import * as StartRunning from '../StartRunning/StartRunning.ts'
import * as Stdout from '../Stdout/Stdout.ts'
import * as WatchUsage from '../WatchUsage/WatchUsage.ts'

const disableVscodeNodeModulesCacheEnvVar = 'VSCODE_MEMORY_LEAK_FINDER_DISABLE_VSCODE_NODE_MODULES_CACHE'
const useStableVscodeRepoPathEnvVar = 'VSCODE_MEMORY_LEAK_FINDER_USE_STABLE_VSCODE_REPO_PATH'

export const initialStart = async (options: ReturnType<typeof ParseArgv.parseArgv> & { isGithubActions: boolean }): Promise<void> => {
  if (options.disableVscodeNodeModulesCache) {
    process.env[disableVscodeNodeModulesCacheEnvVar] = '1'
  } else {
    delete process.env[disableVscodeNodeModulesCacheEnvVar]
  }
  if (options.useStableVscodeRepoPath) {
    process.env[useStableVscodeRepoPathEnvVar] = '1'
  } else {
    delete process.env[useStableVscodeRepoPathEnvVar]
  }
  if (options.computeVscodeNodeModulesCacheKey) {
    await ComputeVscodeNodeModulesCacheKeyFromCommit.computeVscodeNodeModulesCacheKeyFromCommit(options.commit, options.verbose)
    return
  }
  if (options.resolveVscodeCommitHash) {
    await ResolveVscodeCommitHashFromCommit.resolveVscodeCommitHashFromCommit(options.commit)
    return
  }
  if (options.convertRequestsToMocks) {
    await ConvertProxyRequestsToMocks.convertProxyRequestsToMocks()
    return
  }
  if (options.watch) {
    await SpecialStdin.start()
  }
  if (options.watch && !options.filter) {
    await Stdout.write(await WatchUsage.print())
    return
  }
  await StartRunning.startRunning({
    allowCopilotAuthInCi: options.allowCopilotAuthInCi,
    arch: options.arch,
    bisect: options.bisect,
    buildVscodeMinified: options.buildVscodeMinified,
    checkLeaks: options.checkLeaks,
    clearExtensions: options.clearExtensions,
    color: options.color,
    commit: options.commit,
    compressVideo: options.compressVideo,
    continueValue: options.continueValue,
    cwd: options.cwd,
    downloadUserDataZipFileToken: options.downloadUserDataZipFileToken,
    downloadUserDataZipFileUrl: options.downloadUserDataZipFileUrl,
    enableExtensions: options.enableExtensions,
    enableProxy: options.enableProxy,
    launchAgentWindow: options.launchAgentWindow,
    filterValue: options.filter,
    headlessMode: options.headless,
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
    isGithubActions: options.isGithubActions,
    isWindows: options.isWindows,
    login: options.login,
    measure: options.measure,
    measureAfter: options.measureAfter,
    measureNode: options.measureNode,
    measureNodeSubprocess: options.measureNodeSubprocess,
    openDevtools: options.openDevtools,
    webSocketCompression: options.webSocketCompression,
    platform: options.platform,
    processRootStrategy: options.processRootStrategy,
    recordVideo: options.recordVideo,
    requireGrowthPerRun: options.requireGrowthPerRun,
    restartBetween: options.restartBetween,
    runMode: options.runMode,
    runNetworkTestsAnyway: options.runNetworkTestsAnyway,
    runs: options.runs,
    runSkippedTestsAnyway: options.runSkippedTestsAnyway,
    screencastQuality: options.screencastQuality,
    setupOnly: options.setupOnly,
    subprocessRuntime: options.subprocessRuntime,
    shardCount: options.shardCount,
    shardIndex: options.shardIndex,
    startupRuns: options.startupRuns,
    timeoutBetween: options.timeoutBetween,
    timeouts: options.timeouts,
    trackFunctions: options.trackFunctions,
    updateUrl: options.updateUrl,
    useProxyMock: options.useProxyMock,
    vscodePath: options.vscodePath,
    vscodeVersion: options.vscodeVersion,
    workers: options.workers,
  })
}
