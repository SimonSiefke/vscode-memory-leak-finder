import { AsyncLocalStorage } from 'node:async_hooks'

// Each saved snapshot deliberately retains the current asynchronous context.
const snapshots: unknown[] = []

export const run = () => {
  snapshots.push(AsyncLocalStorage.snapshot())
}
