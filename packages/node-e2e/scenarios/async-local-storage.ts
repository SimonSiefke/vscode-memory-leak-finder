import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks'
import { setTimeout as delay } from 'node:timers/promises'

export const runtimes = ['node', 'bun']

const storage = new AsyncLocalStorage<object>()

export const run = async () => {
  await storage.run({ data: 1 }, () => delay(1))
  storage.enterWith({ data: 2 })
  storage.disable()
  const bound = AsyncResource.bind(() => storage.getStore())
  bound()
  new AsyncLocalStorage().run(1, () => AsyncLocalStorage.snapshot())
}
