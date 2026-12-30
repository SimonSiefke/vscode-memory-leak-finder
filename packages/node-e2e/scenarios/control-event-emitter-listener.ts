import { EventEmitter } from 'node:events'

// Reuse the same callback. The listener list grows without allocating more functions.
const emitter = new EventEmitter().setMaxListeners(0)
const listener = () => {}

export const run = () => {
  emitter.on('value', listener)
}
