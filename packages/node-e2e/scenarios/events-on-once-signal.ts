import { addAbortListener, EventEmitter, on, once } from 'node:events'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()
const emitter = new EventEmitter()

// The emitter and signal are long-lived, so finished waits must remove their listeners from both.
export const run = async () => {
  const waiting = once(emitter, 'value', { signal })
  emitter.emit('value')
  await waiting
  const iterator = on(emitter, 'value', { signal })
  emitter.emit('value', 1)
  for await (const _ of iterator) break
  addAbortListener(signal, () => {})[Symbol.dispose]()
}
