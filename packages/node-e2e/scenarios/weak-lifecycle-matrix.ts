import assert from 'node:assert/strict'
import vm from 'node:vm'
import { noop } from '../src/helpers.ts'
import type { Scenarios } from '../src/types.ts'

class Key {}
class Payload {
  key?: Key
}
const targets = [new Key(), new Key(), new Key()]
const registry = new FinalizationRegistry(noop)
const other = new FinalizationRegistry(noop)
const holdings = () => new Array(2048).fill(1)
const left = new WeakMap<object, Payload>()
const right = new WeakMap<object, Payload>()
const symbols = new WeakMap<symbol, number[]>()

// Older versions of process.finalization.register return void.
const register = (target: object) => {
  const payload = new Payload()
  return process.finalization.register(target, () => payload) as unknown as (() => void) | undefined
}

export const scenarios: Scenarios = {
  'registry-token-fanout': {
    run() {
      const token = {}
      for (const target of targets) registry.register(target, holdings(), token)
      assert(registry.unregister(token))
      assert(!registry.unregister(token))
    },
  },
  'registry-interleaved-tokens': {
    run() {
      const a = {}
      const b = {}
      for (const token of [a, b, a, b]) registry.register(targets[0], holdings(), token)
      assert(registry.unregister(a))
      registry.register(targets[0], holdings(), b)
      assert(registry.unregister(b))
    },
  },
  'registry-cross-registry-token': {
    run() {
      const token = {}
      const shared = holdings()
      registry.register(targets[0], shared, token)
      other.register(targets[1], shared, token)
      assert(other.unregister(token))
      assert(registry.unregister(token))
    },
  },
  'registry-foreign-token': {
    run() {
      const [token, held] = vm.runInNewContext('[{},new Array(2048).fill(1)]')
      registry.register(targets[0], held, token)
      assert(registry.unregister(token))
    },
  },
  'registry-token-is-target': {
    run() {
      const target = new Key()
      registry.register(target, holdings(), target)
    },
  },
  'process-finalize-both-events': {
    skip: () => (process.finalization ? undefined : 'process.finalization unavailable'),
    run() {
      const target = new Key()
      process.finalization.register(target, noop)
      process.finalization.registerBeforeExit(target, noop)
      process.finalization.unregister(target)
    },
  },
  'process-finalize-selective': {
    skip() {
      const target = {}
      if (!process.finalization) return 'process.finalization unavailable'
      const dispose = register(target)
      process.finalization.unregister(target)
      return dispose ? undefined : 'individual finalization disposers unavailable'
    },
    run() {
      const first = register(targets[0])!
      const second = register(targets[0])!
      first()
      first()
      second()
    },
  },
  'weakmap-value-backlink': {
    run() {
      const key = new Key()
      const value = new Payload()
      value.key = key
      left.set(key, value)
    },
  },
  'weakmap-crossed-keys': {
    run() {
      const a = new Key()
      const b = new Key()
      const x = new Payload()
      const y = new Payload()
      x.key = b
      y.key = a
      left.set(a, x)
      right.set(b, y)
    },
  },
  'weak-symbol-key': {
    run() {
      const control = Symbol()
      symbols.set(control, holdings())
      symbols.delete(control)
      symbols.set(Symbol(), holdings())
    },
  },
}
