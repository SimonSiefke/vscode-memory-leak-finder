import { createHook } from 'node:async_hooks'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const hook = createHook({ init() {}, destroy() {}, promiseResolve() {} }).enable()
  await new Promise((resolve) => setImmediate(resolve))
  hook.disable()
}
