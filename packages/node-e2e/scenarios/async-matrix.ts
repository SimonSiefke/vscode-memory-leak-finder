import async_hooks, { AsyncLocalStorage, AsyncResource } from 'node:async_hooks'
import diagnostics from 'node:diagnostics_channel'
import domain from 'node:domain'
import events, { EventEmitter, EventEmitterAsyncResource } from 'node:events'
import timers from 'node:timers'
import timersPromises from 'node:timers/promises'
import { callback, expectError, ignoreError, longLivedSignal, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}
const add = (group: string, runs: Record<string, () => unknown>) => {
  for (const [name, run] of Object.entries(runs)) scenarios[`${group}-${name}`] = { run }
}

const emitter = new EventEmitter().setMaxListeners(0)
const target = new EventTarget()
add('emitter', {
  'on-off': () => emitter.on('a', noop).off('a', noop),
  once: () => emitter.once('a', noop).emit('a'),
  prepend: () => emitter.prependOnceListener('a', () => {}).emit('a'),
  'remove-all': () => emitter.on('a', () => {}).removeAllListeners('a'),
  'once-signal': async () => {
    const waiting = events.once(emitter, 'a', { signal: longLivedSignal })
    emitter.emit('a')
    await waiting
  },
  'once-error': async () => {
    const waiting = expectError(() => events.once(emitter, 'a', { signal: longLivedSignal }))
    emitter.emit('error', new Error('stop'))
    await waiting
  },
  'once-abort': async () => {
    const controller = new AbortController()
    const waiting = expectError(() => events.once(emitter, 'a', { signal: controller.signal }))
    controller.abort()
    await waiting
  },
  'on-return': () => (events.on(emitter, 'a', { signal: longLivedSignal }) as any).return(),
  'on-close-event': async () => {
    const iterator = events.on(emitter, 'a', { close: ['end'], signal: longLivedSignal } as any)
    emitter.emit('end')
    for await (const _ of iterator);
  },
  'on-throw': () => ignoreError(() => (events.on(emitter, 'a', { signal: longLivedSignal }) as any).throw(new Error('stop'))),
  'capture-rejections': async () => {
    const value = new EventEmitter({ captureRejections: true }).on('error', noop).on('a', async () => {
      throw new Error('stop')
    })
    value.emit('a')
    await timersPromises.setImmediate()
  },
  'async-resource': () => new EventEmitterAsyncResource({ name: 'a' }).emitDestroy(),
  'async-resource-no-destroy': () => new EventEmitterAsyncResource({ name: 'a' }).emit('a'),
  'dynamic-event-names': () => emitter.once(`event-${Math.random()}`, noop).removeAllListeners(),
  'error-monitor': () => emitter.on(events.errorMonitor, noop).off(events.errorMonitor, noop),
})
add('event-target', {
  'add-remove': () => {
    target.addEventListener('a', noop)
    target.removeEventListener('a', noop)
  },
  once: () => {
    target.addEventListener('a', () => {}, { once: true })
    target.dispatchEvent(new Event('a'))
  },
  'once-signal': () => {
    target.addEventListener('a', () => {}, { once: true, signal: longLivedSignal })
    target.dispatchEvent(new Event('a'))
  },
  'remove-signal': () => {
    const listener = () => {}
    target.addEventListener('a', listener, { signal: longLivedSignal })
    target.removeEventListener('a', listener)
  },
  'signal-abort': () => {
    const controller = new AbortController()
    target.addEventListener('a', () => {}, { signal: controller.signal })
    controller.abort()
  },
  'collected-target-signal': () => new EventTarget().addEventListener('a', () => {}, { signal: longLivedSignal }),
  'once-promise': async () => {
    const waiting = events.once(target, 'a', { signal: longLivedSignal })
    target.dispatchEvent(new Event('a'))
    await waiting
  },
  'on-return': () => (events.on(target as any, 'a', { signal: longLivedSignal }) as any).return(),
  'handler-property': () => {
    const controller = new AbortController()
    controller.signal.onabort = noop
    controller.signal.onabort = null
  },
  'custom-event': () => target.dispatchEvent(new CustomEvent('a', { detail: {} })),
})
add('abort', {
  timeout: () => AbortSignal.timeout(300_000),
  'timeout-listener': () => {
    const signal = AbortSignal.timeout(300_000)
    signal.addEventListener('abort', noop)
    signal.removeEventListener('abort', noop)
  },
  any: () => AbortSignal.any([longLivedSignal]),
  'any-nested': () => AbortSignal.any([AbortSignal.any([longLivedSignal]), new AbortController().signal]),
  'any-timeout': () => AbortSignal.any([longLivedSignal, AbortSignal.timeout(300_000)]),
  'any-listener-removed': () => {
    const signal = AbortSignal.any([longLivedSignal])
    signal.addEventListener('abort', noop)
    signal.removeEventListener('abort', noop)
  },
  'any-aborted': () => {
    const controller = new AbortController()
    AbortSignal.any([longLivedSignal, controller.signal]).addEventListener('abort', noop)
    controller.abort()
  },
  'add-abort-listener': () => events.addAbortListener(longLivedSignal, () => {})[Symbol.dispose](),
})
add('timers', {
  'timeout-clear': () => clearTimeout(setTimeout(noop, 300_000)),
  'timeout-clear-primitive': () => clearTimeout(Number(setTimeout(noop, 300_000))),
  'timeout-primitive-fired': async () => {
    await new Promise<void>((resolve) => void Number(setTimeout(resolve, 1)))
  },
  'timeout-primitive-cleared-by-object': () => {
    const timer = setTimeout(noop, 300_000)
    Number(timer)
    clearTimeout(timer)
  },
  'timeout-close': () => setTimeout(noop, 300_000).close(),
  'timeout-dispose': () => setTimeout(noop, 300_000)[Symbol.dispose](),
  'timeout-unref-clear': () => clearTimeout(setTimeout(noop, 300_000).unref()),
  'timeout-refresh-clear': () => clearTimeout(setTimeout(noop, 300_000).refresh()),
  'timeout-unique-duration': () => clearTimeout(setTimeout(noop, 100_000 + Math.floor(Math.random() * 1e6))),
  'interval-clear': () => clearInterval(setInterval(noop, 300_000)),
  'interval-clear-inside': () =>
    new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        clearInterval(timer)
        resolve()
      }, 1)
    }),
  'immediate-clear': () => clearImmediate(setImmediate(noop)),
  immediate: () => new Promise((resolve) => setImmediate(resolve)),
  'next-tick': () => new Promise<void>((resolve) => process.nextTick(resolve)),
  microtask: () => new Promise<void>((resolve) => queueMicrotask(resolve)),
  'promisified-callback': () => callback((done) => timers.setTimeout(done, 1)),
  'promises-timeout-signal': () => timersPromises.setTimeout(1, undefined, { signal: longLivedSignal }),
  'promises-immediate-signal': () => timersPromises.setImmediate(undefined, { signal: longLivedSignal }),
  'promises-timeout-abort': async () => {
    const controller = new AbortController()
    const waiting = expectError(() => timersPromises.setTimeout(300_000, undefined, { signal: controller.signal }))
    controller.abort()
    await waiting
  },
  'promises-interval-return': async () => {
    for await (const _ of timersPromises.setInterval(1, undefined, { signal: longLivedSignal })) break
  },
  'promises-interval-unused': () => timersPromises.setInterval(300_000, undefined, { signal: longLivedSignal }),
  'promises-scheduler': () => timersPromises.scheduler.wait(1, { signal: longLivedSignal }),
})
const storage = new AsyncLocalStorage<any>()
add('async-context', {
  run: () => storage.run({}, () => timersPromises.setImmediate()),
  exit: () => storage.run({}, () => storage.exit(noop)),
  'enter-with': () => storage.enterWith({}),
  'enter-with-disable': () => {
    storage.enterWith({})
    storage.disable()
  },
  'new-storage': () => new AsyncLocalStorage().run({}, noop),
  'new-storage-enter-with': () => new AsyncLocalStorage().enterWith({}),
  'new-storage-enter-disable': () => {
    const value = new AsyncLocalStorage()
    value.enterWith({})
    value.disable()
  },
  snapshot: () => storage.run({}, () => AsyncLocalStorage.snapshot())(noop),
  bind: () => storage.run({}, () => AsyncLocalStorage.bind(noop))(),
  'timer-in-context': () => storage.run({}, () => clearTimeout(setTimeout(noop, 300_000))),
  'async-resource': () => new AsyncResource('A').runInAsyncScope(noop),
  'async-resource-manual-destroy': () => new AsyncResource('A', { requireManualDestroy: true }).emitDestroy(),
  hook: () => async_hooks.createHook({ init: noop }).enable().disable(),
  'hook-promises': async () => {
    const hook = async_hooks.createHook({ init: noop, before: noop, after: noop, destroy: noop, promiseResolve: noop }).enable()
    await timersPromises.setImmediate()
    hook.disable()
  },
  'execution-resource': () => async_hooks.executionAsyncResource(),
})
const channel = diagnostics.channel('node-e2e-async')
const tracing = diagnostics.tracingChannel('node-e2e-trace')
const handlers = { start: noop, end: noop, asyncStart: noop, asyncEnd: noop, error: noop }
const traced = (run: () => unknown) => async () => {
  tracing.subscribe(handlers)
  await ignoreError(run)
  tracing.unsubscribe(handlers)
}
add('diagnostics', {
  'subscribe-unsubscribe': () => {
    diagnostics.subscribe('node-e2e-a', noop)
    diagnostics.unsubscribe('node-e2e-a', noop)
  },
  'dynamic-channels': () => diagnostics.channel(`node-e2e-${Math.random()}`).hasSubscribers,
  'dynamic-tracing-channels': () => diagnostics.tracingChannel(`node-e2e-${Math.random()}`).hasSubscribers,
  'bind-store': () => {
    channel.bindStore(storage)
    channel.runStores({}, noop)
    channel.unbindStore(storage)
  },
  'trace-sync': traced(() => tracing.traceSync(noop, {})),
  'trace-sync-error': traced(() =>
    tracing.traceSync(() => {
      throw new Error('stop')
    }, {}),
  ),
  'trace-promise': traced(() => tracing.tracePromise(async () => {}, {})),
  'trace-promise-error': traced(() => tracing.tracePromise(async () => Promise.reject(new Error('stop')), {})),
  'trace-callback': traced(() => callback((done) => tracing.traceCallback((next: any) => setImmediate(next), 0, {}, undefined, done))),
})
add('domain', {
  create: () => domain.create(),
  'error-listener': () => domain.create().on('error', noop),
  'run-error-listener': () => domain.create().on('error', noop).run(noop),
  'run-async': async () => {
    const value = domain.create().on('error', noop)
    await value.run(() => timersPromises.setImmediate())
    value.exit()
  },
  'add-remove-emitter': () => {
    const value = domain.create()
    value.add(emitter)
    value.remove(emitter)
  },
  'add-emitter': () => domain.create().add(new EventEmitter()),
  bind: () => domain.create().on('error', noop).bind(noop)(),
  'caught-error': async () => {
    const value = domain.create()
    const caught = new Promise((resolve) => value.on('error', resolve))
    value.run(() => setImmediate(() => value.emit('error', new Error('stop'))))
    await caught
    value.removeAllListeners('error')
  },
})
add('promise', {
  'race-never': () => Promise.race([new Promise(() => {}), Promise.resolve()]),
  'handled-later': async () => {
    const rejected = Promise.reject(new Error('stop'))
    await rejected.catch(noop)
  },
  'with-resolvers': () => (Promise as any).withResolvers().resolve(),
})
