import * as Character from '../Character/Character.ts'
import * as Ide from '../Ide/Ide.ts'
import * as ModeType from '../ModeType/ModeType.ts'
import * as TestRunMode from '../TestRunMode/TestRunMode.ts'

export interface StdinDataState {
  readonly arch: string
  readonly bisect: boolean
  readonly buildVscodeMinified: boolean
  readonly buffering: boolean
  readonly checkLeaks: boolean
  readonly clearExtensions: boolean
  readonly color: boolean
  readonly compressVideo: boolean
  readonly continueValue: string
  readonly cwd: string
  readonly enableExtensions: boolean
  readonly enableProxy: boolean
  readonly launchAgentWindow?: boolean | undefined
  readonly exitCode: number
  readonly filter: string
  readonly headless: boolean
  readonly ide: string
  readonly ideVersion: string
  readonly insidersCommit: string
  readonly inspectExtensions: boolean
  readonly inspectExtensionsPort: number
  readonly inspectIntegratedBrowser: boolean
  readonly inspectProcess: string
  readonly inspectPtyHost: boolean
  readonly inspectPtyHostPort: number
  readonly inspectSharedProcess: boolean
  readonly inspectSharedProcessPort: number
  readonly isGithubActions: boolean
  readonly isWindows: boolean
  readonly measure: string
  readonly measureAfter: boolean
  readonly measureNodeSubprocess?: boolean | undefined
  readonly measureNode: boolean
  readonly mode: number
  readonly openDevtools: boolean
  readonly webSocketCompression: boolean
  readonly pageObjectPath: string
  readonly platform: string
  readonly previousFilters: string[]
  readonly processRootStrategy: string
  readonly recordVideo: boolean
  readonly requireGrowthPerRun: boolean
  readonly restartBetween: boolean
  readonly runMode: number
  readonly runNetworkTestsAnyway: boolean
  readonly runs: number
  readonly runSkippedTestsAnyway: boolean
  readonly showSkippedFailedTestDuration: boolean
  readonly screencastQuality: number
  readonly subprocessRuntime: 'bun' | 'node'
  readonly shardCount?: number | undefined
  readonly shardIndex?: number | undefined
  readonly startupRuns: number
  readonly stdout: string[]
  readonly timeoutBetween: number
  readonly timeouts: boolean
  readonly trackFunctions: boolean
  readonly useProxyMock: boolean
  readonly value: string
  readonly watch: boolean
  readonly workers: boolean
}

let state: StdinDataState = {
  arch: '',
  bisect: false,
  buildVscodeMinified: false,
  buffering: false,
  checkLeaks: false,
  clearExtensions: true,
  color: true,
  compressVideo: false,
  continueValue: '',
  cwd: Character.EmptyString,
  enableExtensions: false,
  enableProxy: false,
  launchAgentWindow: false,
  exitCode: 0,
  filter: Character.EmptyString,
  headless: false,
  ide: Ide.VsCode,
  ideVersion: Ide.VsCode,
  insidersCommit: '',
  inspectExtensions: false,
  inspectExtensionsPort: 5870,
  inspectIntegratedBrowser: false,
  inspectProcess: '',
  inspectPtyHost: false,
  inspectPtyHostPort: 5877,
  inspectSharedProcess: false,
  inspectSharedProcessPort: 5879,
  isGithubActions: false,
  isWindows: false,
  measure: Character.EmptyString,
  measureAfter: false,
  measureNodeSubprocess: false,
  measureNode: false,
  mode: ModeType.Waiting,
  openDevtools: false,
  webSocketCompression: false,
  pageObjectPath: '',
  platform: '',
  previousFilters: [],
  processRootStrategy: 'launch-pid',
  recordVideo: false,
  requireGrowthPerRun: false,
  restartBetween: false,
  runMode: TestRunMode.Auto,
  runNetworkTestsAnyway: false,
  runs: 1,
  runSkippedTestsAnyway: false,
  showSkippedFailedTestDuration: false,
  screencastQuality: 90,
  subprocessRuntime: 'node',
  startupRuns: 1,
  stdout: [],
  timeoutBetween: 0,
  timeouts: true,
  trackFunctions: false,
  useProxyMock: false,
  value: Character.EmptyString,
  watch: false,
  workers: false,
}

export const setState = (newState: StdinDataState): void => {
  state = {
    ...state,
    arch: newState.arch,
    bisect: newState.bisect,
    buildVscodeMinified: newState.buildVscodeMinified,
    checkLeaks: newState.checkLeaks,
    color: newState.color,
    compressVideo: newState.compressVideo,
    continueValue: newState.continueValue,
    cwd: newState.cwd,
    enableExtensions: newState.enableExtensions,
    enableProxy: newState.enableProxy,
    launchAgentWindow: newState.launchAgentWindow,
    headless: newState.headless,
    ide: newState.ide,
    ideVersion: newState.ideVersion,
    insidersCommit: newState.insidersCommit,
    inspectExtensions: newState.inspectExtensions,
    inspectExtensionsPort: newState.inspectExtensionsPort,
    inspectIntegratedBrowser: newState.inspectIntegratedBrowser,
    inspectProcess: newState.inspectProcess,
    inspectPtyHost: newState.inspectPtyHost,
    inspectPtyHostPort: newState.inspectPtyHostPort,
    inspectSharedProcess: newState.inspectSharedProcess,
    inspectSharedProcessPort: newState.inspectSharedProcessPort,
    isGithubActions: newState.isGithubActions,
    isWindows: newState.isWindows,
    measure: newState.measure,
    measureAfter: newState.measureAfter,
    measureNodeSubprocess: newState.measureNodeSubprocess,
    measureNode: newState.measureNode,
    mode: newState.mode,
    pageObjectPath: newState.pageObjectPath,
    platform: newState.platform,
    previousFilters: newState.previousFilters,
    processRootStrategy: newState.processRootStrategy,
    recordVideo: newState.recordVideo,
    requireGrowthPerRun: newState.requireGrowthPerRun,
    restartBetween: newState.restartBetween,
    runMode: newState.runMode,
    runNetworkTestsAnyway: newState.runNetworkTestsAnyway,
    runs: newState.runs,
    runSkippedTestsAnyway: newState.runSkippedTestsAnyway,
    showSkippedFailedTestDuration: newState.showSkippedFailedTestDuration,
    screencastQuality: newState.screencastQuality,
    subprocessRuntime: newState.subprocessRuntime,
    shardCount: newState.shardCount,
    shardIndex: newState.shardIndex,
    startupRuns: newState.startupRuns,
    stdout: newState.stdout,
    timeoutBetween: newState.timeoutBetween,
    timeouts: newState.timeouts,
    trackFunctions: newState.trackFunctions,
    useProxyMock: newState.useProxyMock,
    value: newState.value,
    watch: newState.watch,
    workers: newState.workers,
  }
}

export const setBuffering = (value: boolean): void => {
  state = {
    ...state,
    buffering: value,
  }
}

export const setTestSetup = (): void => {
  state = {
    ...state,
    mode: ModeType.Waiting,
  }
}

export const setTestRunning = (): void => {
  state = {
    ...state,
    mode: ModeType.Running,
  }
}

export const setTestStateChange = (): void => {
  state = {
    ...state,
    mode: ModeType.Waiting,
  }
}

export const isBuffering = (): boolean => {
  return state.buffering
}

export const isWatchMode = (): boolean => {
  return state.watch
}

export const isGithubActions = (): boolean => {
  return state.isGithubActions
}

export const isWindows = (): boolean => {
  return state.isWindows
}

export const shouldCheckLeaks = (): boolean => {
  return state.checkLeaks
}

export const shouldShowSkippedFailedTestDuration = (): boolean => {
  return state.showSkippedFailedTestDuration
}

export const getRuns = (): number => {
  return state.runs
}

export const getState = () => {
  return state
}
