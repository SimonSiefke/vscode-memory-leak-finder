import { once } from 'node:events'

interface ReadableStreamLike {
  emit(event: 'data', data: string): boolean
  on(event: string, listener: (...args: any[]) => void): unknown
  removeListener(event: string, listener: (...args: any[]) => void): unknown
  pause?(): unknown
  resume?(): unknown
  readonly readableEnded?: boolean
  readonly destroyed?: boolean
}

type ErrorChecker = (data: string, stream: ReadableStreamLike, signal: AbortSignal) => Promise<void> | void

const maxRecentOutputLength = 4000

const withRecentOutput = (message: string, recentOutput: string): string => {
  const trimmed = recentOutput.trim()
  if (!trimmed) {
    return message
  }
  return `${message}. Recent output:\n${trimmed}`
}

export const waitForData = async (stream: ReadableStreamLike, key: string, errorChecker: ErrorChecker): Promise<string> => {
  const timeoutMs = 5 * 60 * 1000
  let recentOutput = ''
  if (stream.readableEnded || stream.destroyed) {
    throw new Error(`Output closed while waiting for ${key}`)
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => {
    controller.abort(new Error(withRecentOutput(`Timed out after ${timeoutMs}ms waiting for ${key}`, recentOutput)))
  }, timeoutMs)
  const onClose = () => controller.abort(new Error(withRecentOutput(`Output closed while waiting for ${key}`, recentOutput)))
  stream.on('end', onClose)
  stream.on('close', onClose)
  // Keep unread stderr buffered across async error checks and endpoint readers.
  const onData = () => stream.pause?.()
  stream.pause?.()
  stream.on('data', onData)
  try {
    for (let i = 0; i < 10; i++) {
      const nextData = once(stream as NodeJS.ReadableStream, 'data', { signal: controller.signal })
      stream.resume?.()
      const dataEvents = await nextData
      const data = dataEvents[0] as string
      if (data.includes(key)) {
        return data
      }
      recentOutput = `${recentOutput}${data}`.slice(-maxRecentOutputLength)
      await errorChecker(data, stream, controller.signal)
    }
    return ''
  } catch (error) {
    if (controller.signal.aborted) {
      throw controller.signal.reason
    }
    throw error
  } finally {
    clearTimeout(timeout)
    stream.removeListener('end', onClose)
    stream.removeListener('close', onClose)
    stream.removeListener('data', onData)
  }
}
