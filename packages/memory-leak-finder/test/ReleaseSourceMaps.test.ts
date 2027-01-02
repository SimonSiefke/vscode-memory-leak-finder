import { expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const fixturePath = fileURLToPath(new URL('./fixtures/release-source-maps.mjs', import.meta.url))

const run = async (mode: string) => {
  const { stdout } = await execFileAsync(process.execPath, [fixturePath, mode], { timeout: 10_000 })
  return JSON.parse(stdout)
}

test('releases loaded source maps and does not load them again', async () => {
  expect(await run('source-maps')).toEqual({
    after: { stack: 'default b', state: { files: 0, loads: 1, maps: 0 } },
    before: { stack: 'mapped a', state: { files: 1, loads: 1, maps: 1 } },
  })
}, 15_000)

test('keeps the handler of VS Code when no source maps are used', async () => {
  expect(await run('vscode')).toEqual({ after: { stack: 'default b' }, before: { stack: 'default a' } })
}, 15_000)

test('does nothing without a handler', async () => {
  expect(await run('plain')).toEqual({ after: { stack: 'Error: b' }, before: { stack: 'Error: a' } })
}, 15_000)
