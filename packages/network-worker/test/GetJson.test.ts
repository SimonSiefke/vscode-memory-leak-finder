import { test, expect, jest, beforeEach } from '@jest/globals'

const mockFetch = jest.fn()
const mockSetTimeout = jest.fn(async (_delay: number): Promise<void> => {})

jest.unstable_mockModule('node:http', () => ({}))
jest.unstable_mockModule('node:https', () => ({}))
jest.unstable_mockModule('node:timers/promises', () => ({ setTimeout: mockSetTimeout }))

// @ts-expect-error
globalThis.fetch = mockFetch

const { getJson } = await import('../src/parts/GetJson/GetJson.ts')

beforeEach(() => {
  jest.clearAllMocks()
  mockFetch.mockReset()
})

test('getJson fetches and returns JSON data', async () => {
  const mockData = { name: 'test', value: 123 }
  const mockResponse = {
    // @ts-expect-error
    json: jest.fn().mockResolvedValue(mockData),
    ok: true,
  }
  // @ts-expect-error
  mockFetch.mockResolvedValue(mockResponse)

  const result = await getJson('https://example.com/api/data')

  expect(mockFetch).toHaveBeenCalledWith('https://example.com/api/data', {
    headers: {
      'User-Agent': 'vscode-memory-leak-finder/1.0.0',
    },
    signal: expect.any(AbortSignal),
  })
  expect(result).toEqual(mockData)
})

test('getJson throws error when response is not ok', async () => {
  const mockResponse = {
    ok: false,
    status: 404,
    statusText: 'Not Found',
  }
  // @ts-expect-error
  mockFetch.mockResolvedValue(mockResponse)

  await expect(getJson('https://example.com/api/data')).rejects.toThrow('HTTP 404: Not Found')
  expect(mockFetch).toHaveBeenCalledTimes(1)
})

test('getJson handles timeout', async () => {
  // @ts-expect-error
  mockFetch.mockRejectedValue(new Error('The operation was aborted'))

  await expect(getJson('https://example.com/api/data')).rejects.toThrow()
})

test('getJson retries after a network error', async () => {
  const mockData = { name: 'test' }
  mockFetch
    // @ts-expect-error
    .mockRejectedValueOnce(new TypeError('fetch failed'))
    // @ts-expect-error
    .mockResolvedValueOnce({ json: async () => mockData, ok: true })

  await expect(getJson('https://example.com/api/data')).resolves.toEqual(mockData)
  expect(mockFetch).toHaveBeenCalledTimes(2)
  expect(mockSetTimeout).toHaveBeenCalledTimes(1)
  expect(mockSetTimeout).toHaveBeenCalledWith(1000)
})

test('getJson retries after a server error', async () => {
  const mockData = { name: 'test' }
  mockFetch
    // @ts-expect-error
    .mockResolvedValueOnce({ ok: false, status: 503, statusText: 'Service Unavailable' })
    // @ts-expect-error
    .mockResolvedValueOnce({ json: async () => mockData, ok: true })

  await expect(getJson('https://example.com/api/data')).resolves.toEqual(mockData)
  expect(mockFetch).toHaveBeenCalledTimes(2)
})

test('getJson throws the last error when all attempts fail', async () => {
  // @ts-expect-error
  mockFetch.mockRejectedValue(new TypeError('fetch failed'))

  await expect(getJson('https://example.com/api/data')).rejects.toThrow('fetch failed')
  expect(mockFetch).toHaveBeenCalledTimes(4)
  expect(mockSetTimeout.mock.calls).toEqual([[1000], [3000], [9000]])
})

test('getJson does not retry invalid json', async () => {
  const json = async (): Promise<never> => {
    throw new SyntaxError('Unexpected token')
  }
  // @ts-expect-error
  mockFetch.mockResolvedValue({ json, ok: true })

  await expect(getJson('https://example.com/api/data')).rejects.toThrow('Unexpected token')
  expect(mockFetch).toHaveBeenCalledTimes(1)
})
