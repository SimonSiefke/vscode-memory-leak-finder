import { test, expect, jest, beforeEach } from '@jest/globals'

const mockFetch = jest.fn()

jest.unstable_mockModule('node:http', () => ({}))
jest.unstable_mockModule('node:https', () => ({}))

// @ts-expect-error
globalThis.fetch = mockFetch

const { getJson } = await import('../src/parts/GetJson/GetJson.ts')

beforeEach(() => {
  jest.clearAllMocks()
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
})

test('getJson handles timeout', async () => {
  // @ts-expect-error
  mockFetch.mockRejectedValue(new Error('The operation was aborted'))

  await expect(getJson('https://example.com/api/data')).rejects.toThrow()
})
