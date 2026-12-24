import { addAbortSignal, finished, Readable } from 'node:stream'
import { finished as finishedPromise } from 'node:stream/promises'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

// The long-lived signal is never aborted, so finished streams must remove their listeners from it.
export const run = async () => {
  await Readable.from([1, 2, 3, 4])
    .filter((value) => value % 2 === 0, { signal })
    .map((value) => value * 2, { signal, concurrency: 2 })
    .take(1, { signal })
    .toArray({ signal })
  const readable = addAbortSignal(signal, Readable.from(['a']))
  finished(readable, { signal }, () => {})
  readable.resume()
  await finishedPromise(readable, { signal })
}
