import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'

const mockDownloadAndUnzipVSCode =
  jest.fn<(options: { readonly cachePath: string; readonly platform: string; readonly version: string }) => Promise<string>>()
const mockMakeConsoleReporter = jest.fn<() => Promise<{ report: (report: unknown) => void; error: (error: unknown) => void }>>()
const mockGetVscodeRuntimePath = jest.fn<(vscodeVersion: string, platform: string, arch: string) => Promise<string>>()
const mockSetVscodeRuntimePath = jest.fn<(vscodeVersion: string, path: string, platform: string, arch: string) => Promise<void>>()
const mockGetProductJsonPath = jest.fn<(platform: string, path: string) => string>()
const mockReadJson = jest.fn<(path: string) => Promise<Record<string, unknown>>>()
const mockWriteJson = jest.fn<(path: string, json: Record<string, unknown>) => Promise<void>>()
const mockRemoveUnusedFiles = jest.fn<(platform: string, binaryPath: string) => Promise<void>>()

const mockSetTimeout = jest.fn<(delay: number) => Promise<void>>()

const originalVscodePath = process.env.VSCODE_PATH

jest.unstable_mockModule('node:timers/promises', () => ({ setTimeout: mockSetTimeout }))

jest.unstable_mockModule('@vscode/test-electron', () => ({
  downloadAndUnzipVSCode: mockDownloadAndUnzipVSCode,
  makeConsoleReporter: mockMakeConsoleReporter,
}))

jest.unstable_mockModule('../src/parts/GetVscodeRuntimePath/GetVscodeRuntimePath.ts', () => ({
  getVscodeRuntimePath: mockGetVscodeRuntimePath,
  setVscodeRuntimePath: mockSetVscodeRuntimePath,
}))

jest.unstable_mockModule('../src/parts/GetProductJsonPath/GetProductJsonPath.ts', () => ({
  getProductJsonPath: mockGetProductJsonPath,
}))

jest.unstable_mockModule('../src/parts/JsonFile/JsonFile.ts', () => ({
  readJson: mockReadJson,
  writeJson: mockWriteJson,
}))

jest.unstable_mockModule('../src/parts/RemoveUnusedFiles/RemoveUnusedFiles.ts', () => ({
  removeUnusedFiles: mockRemoveUnusedFiles,
}))

beforeEach(() => {
  jest.resetModules()
  jest.resetAllMocks()
  delete process.env.VSCODE_PATH
  mockGetVscodeRuntimePath.mockResolvedValue('')
  mockMakeConsoleReporter.mockResolvedValue({ report: jest.fn(), error: jest.fn() })
  mockSetVscodeRuntimePath.mockResolvedValue()
  mockGetProductJsonPath.mockReturnValue('/vscode/product.json')
  mockReadJson.mockResolvedValue({})
  mockWriteJson.mockResolvedValue()
  mockRemoveUnusedFiles.mockResolvedValue()
  mockSetTimeout.mockResolvedValue()
})

afterEach(() => {
  process.env.VSCODE_PATH = originalVscodePath
})

test('downloadAndUnzipVscode - retries nested transient errors with increasing delays', async () => {
  const resetError = Object.assign(new Error('read ECONNRESET'), {
    code: 'ECONNRESET',
  })
  const aggregateError = new AggregateError([new Error('request failed'), resetError], 'all download hosts failed')
  mockDownloadAndUnzipVSCode.mockRejectedValueOnce(aggregateError)
  mockDownloadAndUnzipVSCode.mockRejectedValueOnce(aggregateError)
  mockDownloadAndUnzipVSCode.mockRejectedValueOnce(aggregateError)
  mockDownloadAndUnzipVSCode.mockRejectedValueOnce(aggregateError)
  mockDownloadAndUnzipVSCode.mockResolvedValue('/vscode/code')

  const { downloadAndUnzipVscode } = await import('../src/parts/DownloadAndUnzipVscode/DownloadAndUnzipVscode.ts')
  const result = await downloadAndUnzipVscode({
    arch: 'x64',
    insidersCommit: '',
    platform: 'linux',
    updateUrl: '',
    vscodeVersion: '1.100.0',
  })

  expect(result).toBe('/vscode/code')
  expect(mockDownloadAndUnzipVSCode).toHaveBeenCalledTimes(5)
  expect(mockSetTimeout.mock.calls).toEqual([[1000], [3000], [9000], [27_000]])
  expect(mockDownloadAndUnzipVSCode).toHaveBeenCalledWith(expect.objectContaining({ platform: 'linux-x64', version: '1.100.0' }))
  expect(mockSetVscodeRuntimePath).toHaveBeenCalledWith('1.100.0', '/vscode/code', 'linux', 'x64')
})

test('downloadAndUnzipVscode - retries and reports transient errors captured by the download reporter', async () => {
  const resetError = Object.assign(new Error('socket reset'), { code: 'ECONNRESET' })
  const aggregateError = new AggregateError([resetError], 'all download hosts failed')
  mockDownloadAndUnzipVSCode.mockImplementationOnce(async (options) => {
    const { reporter } = options as typeof options & {
      readonly reporter: { report: (report: { readonly stage: string; readonly error: unknown }) => void }
    }
    reporter.report({ stage: 'retrying', error: aggregateError })
    throw new Error('Failed to download and unzip VS Code 1.100.0')
  })
  mockDownloadAndUnzipVSCode.mockResolvedValue('/vscode/code')

  const { downloadAndUnzipVscode } = await import('../src/parts/DownloadAndUnzipVscode/DownloadAndUnzipVscode.ts')
  await expect(
    downloadAndUnzipVscode({ arch: 'x64', insidersCommit: '', platform: 'linux', updateUrl: '', vscodeVersion: '1.100.0' }),
  ).resolves.toBe('/vscode/code')

  expect(mockDownloadAndUnzipVSCode).toHaveBeenCalledTimes(2)
})

test('downloadAndUnzipVscode - retries a transient missing CDN redirect reported by the downloader', async () => {
  mockDownloadAndUnzipVSCode.mockImplementationOnce(async (options) => {
    const { reporter } = options as typeof options & {
      readonly reporter: { report: (report: { readonly stage: string; readonly error: unknown }) => void }
    }
    reporter.report({ stage: 'retrying', error: 'Failed to get VS Code archive location' })
    throw new Error('Failed to download and unzip VS Code 1.100.0')
  })
  mockDownloadAndUnzipVSCode.mockResolvedValue('/vscode/code')

  const { downloadAndUnzipVscode } = await import('../src/parts/DownloadAndUnzipVscode/DownloadAndUnzipVscode.ts')
  await expect(
    downloadAndUnzipVscode({ arch: 'x64', insidersCommit: '', platform: 'linux', updateUrl: '', vscodeVersion: '1.100.0' }),
  ).resolves.toBe('/vscode/code')

  expect(mockDownloadAndUnzipVSCode).toHaveBeenCalledTimes(2)
})

test('downloadAndUnzipVscode - does not retry permanent nested download errors and reports details', async () => {
  const error = Object.assign(new Error('getaddrinfo ENOTFOUND'), {
    code: 'ENOTFOUND',
  })
  mockDownloadAndUnzipVSCode.mockRejectedValue(new AggregateError([error], 'all download hosts failed'))

  const { downloadAndUnzipVscode } = await import('../src/parts/DownloadAndUnzipVscode/DownloadAndUnzipVscode.ts')
  await expect(
    downloadAndUnzipVscode({
      arch: 'x64',
      insidersCommit: '',
      platform: 'linux',
      updateUrl: '',
      vscodeVersion: '1.100.0',
    }),
  ).rejects.toThrow(
    'VS Code 1.100.0 download for linux/x64 failed after 1 attempt(s): AggregateError: all download hosts failed; Error: getaddrinfo ENOTFOUND (ENOTFOUND)',
  )

  expect(mockDownloadAndUnzipVSCode).toHaveBeenCalledTimes(1)
  expect(mockSetTimeout).not.toHaveBeenCalled()
})

test('downloadAndUnzipVscode - reports nested causes after transient retries are exhausted', async () => {
  const resetError = Object.assign(new Error('socket reset'), { code: 'ECONNRESET' })
  const aggregateError = new AggregateError([resetError], 'all download hosts failed')
  mockDownloadAndUnzipVSCode.mockRejectedValue(aggregateError)

  const { downloadAndUnzipVscode } = await import('../src/parts/DownloadAndUnzipVscode/DownloadAndUnzipVscode.ts')
  await expect(
    downloadAndUnzipVscode({ arch: 'x64', insidersCommit: '', platform: 'linux', updateUrl: '', vscodeVersion: '1.100.0' }),
  ).rejects.toThrow(
    'VS Code 1.100.0 download for linux/x64 failed after 5 attempt(s): AggregateError: all download hosts failed; Error: socket reset (ECONNRESET)',
  )

  expect(mockDownloadAndUnzipVSCode).toHaveBeenCalledTimes(5)
  expect(mockSetTimeout).toHaveBeenCalledTimes(4)
})

test('downloadAndUnzipVscode - uses the cached download without retrying', async () => {
  mockGetVscodeRuntimePath.mockResolvedValue('/cached/vscode')

  const { downloadAndUnzipVscode } = await import('../src/parts/DownloadAndUnzipVscode/DownloadAndUnzipVscode.ts')
  await expect(
    downloadAndUnzipVscode({ arch: 'x64', insidersCommit: '', platform: 'linux', updateUrl: '', vscodeVersion: '1.100.0' }),
  ).resolves.toBe('/cached/vscode')

  expect(mockDownloadAndUnzipVSCode).not.toHaveBeenCalled()
})
