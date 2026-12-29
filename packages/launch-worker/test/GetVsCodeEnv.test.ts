import { test, expect } from '@jest/globals'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as GetVsCodeEnv from '../src/parts/GetVsCodeEnv/GetVsCodeEnv.ts'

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
