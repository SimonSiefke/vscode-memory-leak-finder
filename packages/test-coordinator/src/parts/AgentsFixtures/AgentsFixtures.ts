import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import type { RunTestsOptions } from '../RunTestsOptions/RunTestsOptions.ts'
import * as GetProxyTestFolderName from '../GetProxyTestFolderName/GetProxyTestFolderName.ts'

interface AgentsFixture {
  readonly build?: string
  readonly minimumMinor?: number
  readonly platform?: string
}

const agentsFixtures = new Map<string, AgentsFixture>([
  ['agents-window-chat-terminal-lifecycle', { build: 'insiders:d9cccddf6b34357c58b5bbfb60ea03d4c4d1df65', platform: 'linux' }],
  ['agents-window-inbox-canvas-subscriptions', { build: '1.145.0' }],
  ['agents-window-canvas-editor', { minimumMinor: 148 }],
  ['agents-window-inbox-mode-triage', { minimumMinor: 148 }],
  ['agents-window-install-uninstall-plugin', { minimumMinor: 148 }],
])

const getAgentsBuild = ({ commit, insidersCommit, vscodePath, vscodeVersion }: RunTestsOptions): string => {
  return vscodePath || (insidersCommit ? `insiders:${insidersCommit}` : commit || process.env.VSCODE_PATH || vscodeVersion)
}

/** Whether a test needs another VS Code build or platform. Explicitly selected tests always run. */
export const isIncompatible = ({ absolutePath, dirent }: FormattedPath, options: RunTestsOptions): boolean => {
  const { filterValue, launchAgentWindow, platform, runSkippedTestsAnyway } = options
  const name = GetProxyTestFolderName.getProxyTestFolderName(absolutePath)
  const fixture = agentsFixtures.get(name)
  if (!launchAgentWindow || !fixture || runSkippedTestsAnyway || filterValue === name || filterValue === dirent) {
    return false
  }
  const build = getAgentsBuild(options)
  if ((fixture.build && fixture.build !== build) || (fixture.platform && fixture.platform !== platform)) {
    return true
  }
  const stableVersion = /^(\d+)\.(\d+)\.\d+$/.exec(build)
  return Boolean(fixture.minimumMinor && stableVersion?.[1] === '1' && Number(stableVersion[2]) < fixture.minimumMinor)
}

/** These scenarios apply their mock settings and install fixtures before VS Code starts. */
export const getLaunchFixture = (proxyTestFolderName: string, { launchAgentWindow, useProxyMock }: RunTestsOptions): string => {
  return launchAgentWindow && useProxyMock && agentsFixtures.has(proxyTestFolderName) ? proxyTestFolderName : ''
}
