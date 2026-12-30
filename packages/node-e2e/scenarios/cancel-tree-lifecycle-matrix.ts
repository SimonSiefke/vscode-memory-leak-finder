import assert from 'node:assert/strict'
import { EventEmitter, on, once } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setInterval } from 'node:timers/promises'
import { longLivedSignal } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

const emitter = new EventEmitter()
const consumers: Record<string, (signal: AbortSignal) => Promise<unknown>> = {
  once: (signal) => once(emitter, 'unpublished', { signal }),
  iterator: (signal) => on(emitter, 'unpublished', { signal }).next(),
  interval: (signal) => setInterval(60000, null, { signal }).next(),
  pipeline: (signal) =>
    pipeline(
      new PassThrough(),
      new Writable({
        write(_chunk, _encoding, done) {
          done()
        },
      }),
      { signal },
    ),
  'web-pipe': (signal) => new ReadableStream().pipeTo(new WritableStream(), { signal }),
}

export const scenarios: Record<string, Scenario> = {}
for (const [kind, wait] of Object.entries(consumers)) {
  for (const shape of ['diamond', 'dispatch', 'follow-up', 'fanout']) {
    scenarios[kind + '-' + shape] = {
      async run() {
        const first = new AbortController()
        const second = new AbortController()
        const reason = new Error('first')
        const later = new Error('second')
        const branch = AbortSignal.any([longLivedSignal, first.signal])
        const other = shape === 'diamond' ? AbortSignal.any([first.signal, second.signal]) : second.signal
        const signal = AbortSignal.any([branch, other])
        let notifications = 0
        signal.addEventListener(
          'abort',
          () => {
            notifications++
          },
          { once: true },
        )
        if (shape === 'dispatch') first.signal.addEventListener('abort', () => second.abort(later), { once: true })
        const pending = Array.from({ length: shape === 'fanout' ? 3 : 1 }, () =>
          assert.rejects(wait(signal), (error: unknown) => {
            if (kind === 'web-pipe') assert.equal(error, signal.reason)
            else assert.equal((error as Error).name, 'AbortError')
            return true
          }),
        )
        first.abort(reason)
        await Promise.all(pending)
        if (shape === 'follow-up') second.abort(later)
        assert.equal(notifications, 1)
        assert.equal(signal.reason, reason)
      },
    }
  }
}
