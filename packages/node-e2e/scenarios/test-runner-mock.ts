import { mock } from 'node:test'

export const runtimes = ['node', 'bun']

export const run = () => {
  const target = { method() {} }
  mock.method(target, 'method', () => {})
  target.method()
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  setTimeout(() => {}, 1000)
  mock.timers.tick(1000)
  mock.reset()
  mock.fn()()
  mock.restoreAll()
}
