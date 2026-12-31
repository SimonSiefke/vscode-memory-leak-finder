import { test, expect } from '@jest/globals'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import * as GetVsCodeEnv from '../src/parts/GetVsCodeEnv/GetVsCodeEnv.ts'
import * as Root from '../src/parts/Root/Root.ts'

const execFileAsync = promisify(execFile)

test('getVsCodeEnv - remove node options', () => {
  const runtimeDir = '/test'
  const processEnv = {
    NODE_OPTIONS: '--max-old-space-size=8192',
  }
  expect(GetVsCodeEnv.getVsCodeEnv({ processEnv, runtimeDir })).toMatchObject({
    XDG_RUNTIME_DIR: '/test',
  })
})

test('getVsCodeEnv - remove electron run as node', () => {
  const runtimeDir = '/test'
  const processEnv = {
    ELECTRON_RUN_AS_NODE: 'true',
  }
  expect(GetVsCodeEnv.getVsCodeEnv({ processEnv, runtimeDir })).toMatchObject({
    XDG_RUNTIME_DIR: '/test',
  })
})

test('getVsCodeEnv - empty agent sessions', async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), 'get-vscode-env-'))
  try {
    const env = GetVsCodeEnv.getVsCodeEnv({ processEnv: { VMLF_EMPTY_AGENT_SESSIONS: '1' }, runtimeDir: '/test', userDataDir })
    const folders = [env.COPILOT_HOME, env.CODEX_HOME, env.CLAUDE_CONFIG_DIR]
    expect(folders).toEqual(['copilot-home', 'codex-home', 'claude-home'].map((name) => join(userDataDir, name)))
    expect(folders.map((folder) => existsSync(folder ?? ''))).toEqual([true, true, true])
  } finally {
    await rm(userDataDir, { force: true, recursive: true })
  }
})

test('getVsCodeEnv - git does not find the enclosing repository from the test workspace', async () => {
  const { stdout: enclosingRepository } = await execFileAsync('git', ['rev-parse', '--show-toplevel'], { cwd: Root.root })
  expect(enclosingRepository.trim()).not.toBe('')
  const testWorkspacePath = await mkdtemp(join(Root.root, '.vscode-test-workspace-'))
  try {
    const env = GetVsCodeEnv.getVsCodeEnv({ processEnv: process.env })
    await expect(execFileAsync('git', ['rev-parse', '--show-toplevel'], { cwd: testWorkspacePath, env })).rejects.toThrow(
      'not a git repository',
    )
    await execFileAsync('git', ['init'], { cwd: testWorkspacePath, env })
    const { stdout } = await execFileAsync('git', ['rev-parse', '--show-prefix'], { cwd: testWorkspacePath, env })
    expect(stdout.trim()).toBe('')
  } finally {
    await rm(testWorkspacePath, { force: true, recursive: true })
  }
})

test('getVsCodeEnv - keeps existing git ceiling directories', () => {
  const processEnv = {
    GIT_CEILING_DIRECTORIES: '/existing',
  }
  expect(GetVsCodeEnv.getVsCodeEnv({ processEnv }).GIT_CEILING_DIRECTORIES).toBe(`/existing${delimiter}${Root.root}`)
})
