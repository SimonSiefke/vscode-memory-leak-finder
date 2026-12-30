import { setTimeout } from 'node:timers/promises'

const retryDelays = [1000, 3000, 9000]

class HttpError extends Error {
  readonly status: number

  constructor(status: number, statusText: string) {
    super(`HTTP ${status}: ${statusText}`)
    this.status = status
  }
}

const isRetryable = (error: unknown): boolean => {
  if (error instanceof HttpError) {
    return error.status === 408 || error.status === 429 || error.status >= 500
  }
  // Invalid JSON is a server problem that a retry will not fix. Everything else
  // is a connection failure or a timeout.
  return !(error instanceof SyntaxError)
}

const fetchJson = async (url: string): Promise<any> => {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'vscode-memory-leak-finder/1.0.0',
    },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    throw new HttpError(response.status, response.statusText)
  }
  return await response.json()
}

export const getJson = async (url: string): Promise<any> => {
  for (const delay of retryDelays) {
    try {
      return await fetchJson(url)
    } catch (error) {
      if (!isRetryable(error)) {
        throw error
      }
      await setTimeout(delay)
    }
  }
  return fetchJson(url)
}
