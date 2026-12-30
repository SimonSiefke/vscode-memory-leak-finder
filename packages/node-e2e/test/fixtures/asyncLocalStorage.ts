import { AsyncLocalStorage } from 'node:async_hooks'
import { setImmediate } from 'node:timers/promises'

// Keep only the most recent asynchronous context.
let last: ReturnType<typeof AsyncLocalStorage.snapshot> | undefined

export const scenarios = {
  last: {
    async run() {
      await setImmediate()
      last = AsyncLocalStorage.snapshot()
    },
    teardown() {
      last?.(() => {})
      last = undefined
    },
  },
  clean: { run: () => setImmediate() },
  skipped: {
    skip: () => 'unsupported',
    run: () => {
      throw new Error('skipped scenario ran')
    },
  },
}
