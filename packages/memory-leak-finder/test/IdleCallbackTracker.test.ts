import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'

const evaluate = jest.fn(async (_session: unknown, options: { readonly expression: string }) => {
  return new Function(`return ${options.expression}`)()
})

jest.unstable_mockModule('../src/parts/DevtoolsProtocol/DevtoolsProtocol.ts', () => ({
  DevtoolsProtocolRuntime: { evaluate },
}))

const IdleCallbackTracker = await import('../src/parts/IdleCallbackTracker/IdleCallbackTracker.ts')

type IdleCallback = (deadline: { readonly didTimeout: boolean; timeRemaining: () => number }) => void

const session = {} as any
const globals = globalThis as any
let queue: Map<number, IdleCallback>
let nextId: number

const fakeRequestIdleCallback = (callback: IdleCallback, _options?: { readonly timeout?: number }): number => {
  const id = nextId++
  queue.set(id, callback)
  return id
}

const fakeCancelIdleCallback = (id: number): void => {
  queue.delete(id)
}

// Runs every callback that was queued before this idle period started, like a browser idle period.
const runIdlePeriod = (): void => {
  const callbacks = [...queue.entries()]
  queue.clear()
  for (const [, callback] of callbacks) {
    callback({ didTimeout: false, timeRemaining: () => 50 })
  }
}

const getCounts = async () => {
  const promise = IdleCallbackTracker.getCounts(session)
  await Promise.resolve()
  runIdlePeriod()
  return promise
}

beforeEach(() => {
  queue = new Map()
  nextId = 1
  globals.requestIdleCallback = fakeRequestIdleCallback
  globals.cancelIdleCallback = fakeCancelIdleCallback
})

afterEach(async () => {
  await IdleCallbackTracker.cleanup(session)
  delete globals.requestIdleCallback
  delete globals.cancelIdleCallback
  jest.clearAllMocks()
})

test('counts requested, completed, cancelled and pending idle callbacks', async () => {
  await IdleCallbackTracker.start(session)

  const completedCallback = jest.fn()
  globals.requestIdleCallback(completedCallback)
  const cancelledId = globals.requestIdleCallback(() => {})
  globals.cancelIdleCallback(cancelledId)

  await expect(getCounts()).resolves.toEqual({ cancelled: 1, completed: 1, pending: 0, requested: 2 })
  expect(completedCallback).toHaveBeenCalledTimes(1)
  expect(evaluate).toHaveBeenCalledWith(session, expect.objectContaining({ awaitPromise: true }))
})

test('passes the deadline and options through to the original API', async () => {
  const requestSpy = jest.fn(fakeRequestIdleCallback)
  globals.requestIdleCallback = requestSpy
  await IdleCallbackTracker.start(session)

  const callback = jest.fn()
  const id = globals.requestIdleCallback(callback, { timeout: 500 })
  expect(requestSpy).toHaveBeenCalledWith(expect.any(Function), { timeout: 500 })
  expect(typeof id).toBe('number')

  runIdlePeriod()
  expect(callback).toHaveBeenCalledWith(expect.objectContaining({ didTimeout: false }))
})

test('a self-rescheduling idle loop stays pending', async () => {
  await IdleCallbackTracker.start(session)

  let runs = 0
  const loop = (): void => {
    runs++
    globals.requestIdleCallback(loop)
  }
  globals.requestIdleCallback(loop)
  runIdlePeriod()
  runIdlePeriod()

  const counts = await getCounts()
  expect(runs).toBe(3)
  expect(counts).toEqual({ cancelled: 0, completed: 3, pending: 1, requested: 4 })
})

test('ignores callbacks requested before tracking and does not count unknown cancellations', async () => {
  const untrackedId = globals.requestIdleCallback(() => {})
  await IdleCallbackTracker.start(session)

  globals.cancelIdleCallback(untrackedId)
  globals.cancelIdleCallback(12_345)

  await expect(getCounts()).resolves.toEqual({ cancelled: 0, completed: 0, pending: 0, requested: 0 })
})

test('cleanup restores the original functions and restarting disposes the previous tracker', async () => {
  await IdleCallbackTracker.start(session)
  const firstSpy = globals.requestIdleCallback
  expect(firstSpy).not.toBe(fakeRequestIdleCallback)

  globals.requestIdleCallback(() => {})
  await IdleCallbackTracker.start(session)
  expect(globals.requestIdleCallback).not.toBe(firstSpy)
  await expect(getCounts()).resolves.toEqual({ cancelled: 0, completed: 0, pending: 0, requested: 0 })

  await IdleCallbackTracker.cleanup(session)
  expect(globals.requestIdleCallback).toBe(fakeRequestIdleCallback)
  expect(globals.cancelIdleCallback).toBe(fakeCancelIdleCallback)
  await expect(IdleCallbackTracker.getCounts(session)).resolves.toEqual({ cancelled: 0, completed: 0, pending: 0, requested: 0 })
})

test('fails clearly when the idle callback API is unavailable', async () => {
  delete globals.requestIdleCallback
  await expect(IdleCallbackTracker.start(session)).rejects.toThrow(
    'idle-callback-count requires requestIdleCallback and cancelIdleCallback',
  )
})
