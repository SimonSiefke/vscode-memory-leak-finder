import { afterAll, beforeAll, expect, jest, test } from '@jest/globals'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = await mkdtemp(join(tmpdir(), 'initializing-message-'))

jest.unstable_mockModule('../src/parts/Root/Root.ts', () => ({ root }))

const { shouldShowInitializingMessage } = await import('../src/parts/ShouldShowInitializingMessage/ShouldShowInitializingMessage.ts')

const options = {
  arch: 'x64',
  commit: '',
  ide: 'vscode',
  insidersCommit: '',
  platform: 'linux',
  vscodePath: '',
  vscodeVersion: '1.0.0',
}

const originalVscodePath = process.env.VSCODE_PATH

const writeCache = async (key: string, content: string): Promise<void> => {
  await writeFile(join(root, '.vscode-runtime-paths', `${key}-linux-x64.json`), content)
}

beforeAll(async () => {
  delete process.env.VSCODE_PATH
  await mkdir(join(root, '.vscode-runtime-paths'))
  await writeFile(join(root, 'code'), '')
})

afterAll(async () => {
  if (originalVscodePath !== undefined) {
    process.env.VSCODE_PATH = originalVscodePath
  }
  await rm(root, { force: true, recursive: true })
})

test('shouldShowInitializingMessage - not downloaded', async () => {
  expect(await shouldShowInitializingMessage({ ...options, vscodeVersion: '1.0.1' })).toBe(true)
})

test('shouldShowInitializingMessage - already downloaded', async () => {
  await writeCache('1.0.0', JSON.stringify({ uri: pathToFileURL(join(root, 'code')).toString() }))
  expect(await shouldShowInitializingMessage(options)).toBe(false)
})

test('shouldShowInitializingMessage - insiders commit is used before the version', async () => {
  await writeCache('1.0.0', JSON.stringify({ path: join(root, 'code') }))
  expect(await shouldShowInitializingMessage({ ...options, insidersCommit: 'abc' })).toBe(true)
  await writeCache('abc', JSON.stringify({ path: join(root, 'code') }))
  expect(await shouldShowInitializingMessage({ ...options, insidersCommit: 'abc' })).toBe(false)
})

test('shouldShowInitializingMessage - downloaded files were removed', async () => {
  await writeCache('1.0.2', JSON.stringify({ path: join(root, 'missing') }))
  expect(await shouldShowInitializingMessage({ ...options, vscodeVersion: '1.0.2' })).toBe(true)
})

test('shouldShowInitializingMessage - invalid cache file', async () => {
  await writeCache('1.0.3', '{')
  expect(await shouldShowInitializingMessage({ ...options, vscodeVersion: '1.0.3' })).toBe(true)
})

test('shouldShowInitializingMessage - nothing to download', async () => {
  const missing = { ...options, vscodeVersion: '1.0.1' }
  expect(await shouldShowInitializingMessage({ ...missing, vscodePath: '/test/code' })).toBe(false)
  expect(await shouldShowInitializingMessage({ ...missing, commit: 'abc' })).toBe(false)
  expect(await shouldShowInitializingMessage({ ...missing, ide: 'cursor' })).toBe(false)
})
