import { existsSync } from 'node:fs'
import { delimiter, join } from 'path'
import * as Root from '../Root/Root.ts'

export const getVsCodeEnv = ({
  processEnv,
  proxyEnvVars,
  runtimeDir,
  userDataDir,
}: {
  processEnv: NodeJS.ProcessEnv
  runtimeDir?: string
  proxyEnvVars?: any
  userDataDir?: string
}): NodeJS.ProcessEnv => {
  const env = {
    ...processEnv,
  }
  if (process.platform === 'linux') {
    if (existsSync('/bin/bash')) {
      env.SHELL = '/bin/bash'
    } else if (existsSync('/usr/bin/bash')) {
      env.SHELL = '/usr/bin/bash'
    }
  }
  if (runtimeDir) {
    env.XDG_RUNTIME_DIR = runtimeDir
  }
  // The test workspace is inside this checkout. Extensions can open the
  // enclosing repository through the Git API, even when
  // git.openRepositoryInParentFolders is never, so stop Git from finding it.
  env.GIT_CEILING_DIRECTORIES = [processEnv.GIT_CEILING_DIRECTORIES, Root.root].filter(Boolean).join(delimiter)
  delete env.GIT_ASKPASS
  delete env.VSCODE_GIT_ASKPASS_MAIN
  delete env.VSCODE_GIT_ASKPASS_EXTRA_ARGS
  delete env.VSCODE_GIT_IPC_HANDLE
  delete env.VSCODE_GIT_ASKPASS_NODE
  delete env.NODE_OPTIONS
  delete env.ELECTRON_RUN_AS_NODE

  if (processEnv.CI || processEnv.GITHUB_ACTIONS) {
    env.COPILOT_DISABLE_KEYTAR = '1'
    if (userDataDir) {
      env.COPILOT_HOME = join(userDataDir, 'copilot-home')
    }
  }

  // Set HTTP_PROXY/HTTPS_PROXY environment variables if proxy is configured
  Object.assign(env, proxyEnvVars)

  return env
}
