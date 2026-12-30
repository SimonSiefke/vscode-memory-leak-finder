import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'

const initialize = jest.fn() as any
const initialStart = jest.fn() as any

jest.unstable_mockModule('../src/parts/StdoutWorker/StdoutWorker.ts', () => ({
  initialize,
  invoke: jest.fn(),
}))
jest.unstable_mockModule('../src/parts/InitialStart/InitialStart.ts', () => ({
  initialStart,
}))

const Cli = await import('../src/parts/Cli/Cli.ts')
const { getHelpMessage } = await import('../src/parts/GetHelpMessage/GetHelpMessage.ts')

let write: any

beforeEach(() => {
  jest.clearAllMocks()
  write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
})

afterEach(() => {
  write.mockRestore()
})

test.each([
  [['--help']],
  [['-h']],
  [['--only', 'base', '--help']],
  [['--unknown-option', '--help']],
  [['--measure', 'duplicate-code', '--help']],
])('%j prints help without starting anything', async (argv) => {
  await Cli.run('linux', 'x64', argv, {})
  expect(write.mock.calls).toEqual([[getHelpMessage()]])
  expect(initialize).not.toHaveBeenCalled()
  expect(initialStart).not.toHaveBeenCalled()
})
