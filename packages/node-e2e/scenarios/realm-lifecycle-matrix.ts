import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { EventEmitter } from 'node:events'
import vm from 'node:vm'
import { noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

const emitter = new EventEmitter()
const target = new EventTarget()
const messages = channel('e2e.realm')
const registry = new FinalizationRegistry(noop)
const registrations: Record<string, (listener: () => void) => () => void> = {
  emitter(listener) {
    emitter.on('notify', listener)
    emitter.emit('notify')
    return () => emitter.off('notify', listener)
  },
  target(listener) {
    target.addEventListener('notify', listener)
    target.dispatchEvent(new Event('notify'))
    return () => target.removeEventListener('notify', listener)
  },
  diagnostics(listener) {
    messages.subscribe(listener)
    messages.publish({})
    return () => messages.unsubscribe(listener)
  },
  registry(listener) {
    const token = {}
    registry.register(target, listener, token)
    listener()
    return () => assert(registry.unregister(token))
  },
  timer(listener) {
    const handle = setTimeout(listener, 60000)
    listener()
    return () => clearTimeout(handle)
  },
}

const endings = {
  return: '42',
  throw: 'throw new Error("guest failed")',
  reject: '(async () => { await Promise.resolve(); throw new Error("guest failed") })()',
  timeout: 'for (;;) {}',
}
export const scenarios: Record<string, Scenario> = {}
for (const [kind, register] of Object.entries(registrations)) {
  for (const [end, code] of Object.entries(endings)) {
    let script: vm.Script
    scenarios[kind + '-' + end] = {
      setup() {
        script = new vm.Script(`
          const payload = new Uint8Array(8192)
          install(function guestCallback() { payload[0]++; record() });
          ${code}
        `)
      },
      async run() {
        let cleanup: (() => void) | undefined
        let calls = 0
        const context = vm.createContext({
          install(listener: () => void) {
            cleanup = register(listener)
          },
          record() {
            calls++
          },
        })
        try {
          switch (end) {
            case 'return':
              assert.equal(script.runInContext(context), 42)
              break
            case 'throw':
              assert.throws(() => script.runInContext(context), /guest failed/)
              break
            case 'reject':
              await assert.rejects(script.runInContext(context), /guest failed/)
              break
            case 'timeout':
              assert.throws(() => script.runInContext(context, { timeout: 20 }), { code: 'ERR_SCRIPT_EXECUTION_TIMEOUT' })
              break
          }
          assert.equal(calls, 1)
        } finally {
          cleanup?.()
        }
      },
    }
  }
}
