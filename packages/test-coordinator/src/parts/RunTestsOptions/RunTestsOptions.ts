export interface RunTestsOptions {
  readonly allowCopilotAuthInCi: boolean
  readonly arch: string
  readonly bisect?: boolean
  readonly buildVscodeMinified: boolean
  readonly checkLeaks: boolean
  readonly clearExtensions: boolean
  readonly color: boolean
  readonly commit: string
  readonly compressVideo: boolean
  readonly continueValue: string
  readonly cwd: string
  readonly downloadUserDataZipFileToken: string
  readonly downloadUserDataZipFileUrl: string
  readonly enableExtensions: boolean
  readonly enableProxy: boolean
  readonly launchAgentWindow?: boolean | undefined
  readonly filterValue: string
  readonly headlessMode: boolean
  readonly ide: any
  readonly ideVersion: any
  readonly insidersCommit: string
  readonly inspectExtensions: boolean
  readonly inspectExtensionsPort: number
  readonly inspectIntegratedBrowser: boolean
  readonly inspectProcess?: string
  readonly inspectPtyHost: boolean
  readonly inspectPtyHostPort: number
  readonly inspectSharedProcess: boolean
  readonly inspectSharedProcessPort: number
  readonly isGithubActions: boolean
  readonly login: boolean
  readonly measure: string
  readonly measureAfter: boolean
  readonly measureNode: boolean
  readonly measureNodeSubprocess?: boolean
  readonly openDevtools: boolean
  readonly webSocketCompression: boolean
  readonly pageObjectPath: string
  readonly platform: string
  readonly recordVideo: boolean
  readonly requireGrowthPerRun?: boolean
  readonly restartBetween: boolean
  readonly root: string
  readonly runMode: number
  readonly runNetworkTestsAnyway: boolean
  readonly runs: number
  readonly runSkippedTestsAnyway: boolean
  readonly screencastQuality: number
  readonly setupOnly: boolean
  readonly subprocessRuntime?: 'bun' | 'node'
  readonly shardCount?: number | undefined
  readonly shardIndex?: number | undefined
  readonly startupRuns: number
  readonly timeoutBetween: number
  readonly timeouts: any
  readonly trackFunctions: boolean
  readonly updateUrl: string
  readonly useProxyMock: boolean
  readonly vscodePath: string
  readonly vscodeVersion: string
}

export interface RunTestsWithCallbackOptions extends RunTestsOptions {
  readonly addDisposable: (fn: () => Promise<void>) => void
  readonly callback: (...param: readonly any[]) => Promise<void>
  readonly clearDisposables: () => Promise<void>
  readonly getTimeStamp: () => number
}

export interface ProxyTestFolderOptions {
  readonly proxyTestFolderName: string
}
