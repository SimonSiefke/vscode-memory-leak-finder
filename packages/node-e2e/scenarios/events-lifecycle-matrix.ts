import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { channel, tracingChannel } from 'node:diagnostics_channel'
import { EventEmitter, on } from 'node:events'
import { performance, PerformanceObserver } from 'node:perf_hooks'
import { longLivedSignal, nextEvent, noop } from '../src/helpers.ts'
import type { Scenarios } from '../src/types.ts'

class Payload {}
class PausableEmitter extends EventEmitter {
  paused = false
  pause() {
    this.paused = true
  }
  resume() {
    this.paused = false
  }
}
const emitter = new PausableEmitter({ captureRejections: true })
const target = new EventTarget()
const messages = channel('e2e.lifecycle')
const tracing = tracingChannel('e2e.callback')
const first = new AsyncLocalStorage()
const second = new AsyncLocalStorage()

export const scenarios: Scenarios = {
  'events-paused-return': {
    async run() {
      const iterator = on(emitter, 'data', { highWaterMark: 1 })
      emitter.emit('data', new Payload())
      emitter.emit('data', new Payload())
      assert(emitter.paused)
      await iterator.return!()
      emitter.resume()
    },
  },
  'events-many-waiters-close': {
    async run() {
      const iterator = on(emitter, 'data', { close: ['end', 'close'], signal: longLivedSignal })
      const pending = [iterator.next(), iterator.next(), iterator.next()]
      emitter.emit('close')
      assert((await Promise.all(pending)).every((result) => result.done))
    },
  },
  'events-once-nested-emit': {
    run() {
      const payload = new Payload()
      emitter.once('nested', () => {
        emitter.once('nested', (value) => {
          assert.equal(value, payload)
        })
        emitter.emit('nested', payload)
      })
      emitter.emit('nested')
    },
  },
  'events-rejection-after-off': {
    async run() {
      const pending = Promise.withResolvers<void>()
      const listener = () => pending.promise
      const caught = nextEvent(emitter, 'error')
      emitter.on('request', listener)
      emitter.emit('request')
      emitter.off('request', listener)
      const error = new Error('request failed')
      pending.reject(error)
      assert.equal(await caught, error)
    },
  },
  'target-abort-during-dispatch': {
    run() {
      const controller = new AbortController()
      const abort = () => controller.abort()
      target.addEventListener('request', abort)
      for (let i = 0; i < 3; i++)
        target.addEventListener('request', () => assert.fail('listener survived abort'), { signal: controller.signal })
      target.dispatchEvent(new Event('request'))
      target.removeEventListener('request', abort)
      target.dispatchEvent(new Event('request'))
    },
  },
  'diagnostics-rebind-store': {
    run() {
      const payload = new Payload()
      messages.bindStore(first, () => payload)
      messages.bindStore(second)
      try {
        messages.runStores({}, () => assert.equal(first.getStore(), payload))
        messages.unbindStore(first)
        messages.bindStore(first, () => 'new')
        messages.runStores(payload, () => {
          assert.equal(first.getStore(), 'new')
          assert.equal(second.getStore(), payload)
        })
      } finally {
        messages.unbindStore(first)
        messages.unbindStore(second)
      }
    },
  },
  'diagnostics-unsubscribe-in-publish': {
    run() {
      const payload = new Payload()
      const unsubscribe = () => {
        assert(messages.unsubscribe(unsubscribe))
      }
      messages.subscribe(unsubscribe)
      messages.publish(payload)
      const check = (data: unknown) => assert.equal(data, payload)
      messages.subscribe(check)
      messages.publish(payload)
      messages.unsubscribe(check)
    },
  },
  'tracing-callback-error': {
    async run() {
      const handlers = { start: noop, end: noop, asyncStart: noop, asyncEnd: noop, error: noop }
      tracing.subscribe(handlers)
      try {
        const error = new Error('callback failed')
        const result = await new Promise<Error>((resolve) => {
          tracing.traceCallback((done: (err: Error) => void) => setImmediate(done, error), 0, {}, undefined, resolve)
        })
        assert.equal(result, error)
      } finally {
        tracing.unsubscribe(handlers)
      }
    },
  },
  'observer-disconnect-in-callback': {
    run: () =>
      new Promise<void>((resolve) => {
        const observer = new PerformanceObserver(() => {
          performance.mark('nested', { detail: new Payload() })
          observer.disconnect()
          performance.clearMarks('first')
          performance.clearMarks('nested')
          resolve()
        })
        observer.observe({ entryTypes: ['mark'] })
        performance.mark('first')
      }),
  },
  'observer-take-records': {
    run() {
      const observer = new PerformanceObserver(noop)
      observer.observe({ entryTypes: ['mark'] })
      performance.mark('detail', { detail: new Uint8Array(65536) })
      assert.equal(observer.takeRecords().length, 1)
      performance.clearMarks('detail')
      observer.disconnect()
    },
  },
}
