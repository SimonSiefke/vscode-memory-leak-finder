import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import type { Scenarios } from '../src/types.ts'

class Payload {}
class CleanupError extends Error {
  payload = new Payload()
}
const skip = () => (typeof DisposableStack === 'function' ? undefined : 'disposable stacks unavailable')

export const scenarios: Scenarios = {
  'dispose-stack-move': {
    skip,
    run() {
      const stack = new DisposableStack()
      let disposed = 0
      for (let i = 0; i < 3; i++)
        stack.adopt(new Payload(), () => {
          disposed++
        })
      const owner = stack.move()
      stack.dispose()
      assert.equal(disposed, 0)
      owner.dispose()
      assert.equal(disposed, 3)
    },
  },
  'dispose-stack-reenter': {
    skip,
    run() {
      const stack = new DisposableStack()
      let calls = 0
      stack.defer(() => {
        calls++
      })
      stack.defer(() => stack.dispose())
      stack.dispose()
      assert.equal(calls, 1)
    },
  },
  'dispose-stack-suppressed': {
    skip,
    run() {
      const stack = new DisposableStack()
      for (let i = 0; i < 3; i++)
        stack.defer(() => {
          throw new CleanupError()
        })
      assert.throws(
        () => stack.dispose(),
        (error: unknown) => {
          assert(error instanceof SuppressedError)
          assert(error.error instanceof CleanupError)
          assert(error.suppressed instanceof SuppressedError)
          assert(error.suppressed.error instanceof CleanupError)
          assert(error.suppressed.suppressed instanceof CleanupError)
          return true
        },
      )
    },
  },
  'async-dispose-mixed': {
    skip,
    async run() {
      const stack = new AsyncDisposableStack()
      const calls: string[] = []
      stack.use({
        [Symbol.dispose]() {
          calls.push('sync')
        },
      })
      stack.use({
        async [Symbol.asyncDispose]() {
          await setImmediate()
          calls.push('async')
        },
      })
      await stack.disposeAsync()
      assert.deepEqual(calls, ['async', 'sync'])
    },
  },
  'async-dispose-rejection': {
    skip,
    async run() {
      const stack = new AsyncDisposableStack()
      let cleaned = false
      stack.adopt(new Payload(), () => {
        cleaned = true
      })
      stack.defer(async () => {
        await setImmediate()
        throw new CleanupError()
      })
      stack.adopt(new Payload(), () => {})
      await assert.rejects(stack.disposeAsync(), CleanupError)
      assert(cleaned)
    },
  },
  'async-dispose-concurrent': {
    skip,
    async run() {
      const stack = new AsyncDisposableStack()
      const release = Promise.withResolvers<void>()
      let calls = 0
      stack.defer(() => {
        calls++
        return release.promise
      })
      const both = [stack.disposeAsync(), stack.disposeAsync()]
      release.resolve()
      await Promise.all(both)
      assert.equal(calls, 1)
    },
  },
  'iterator-flatmap-take': {
    run() {
      let closed = 0
      function* values() {
        try {
          yield new Payload()
          yield new Payload()
        } finally {
          closed++
        }
      }
      const items = values()
        .flatMap(() => values())
        .take(1)
        .toArray()
      assert.equal(items.length, 1)
      assert.equal(closed, 2)
    },
  },
  'iterator-map-throw': {
    run() {
      let closed = false
      function* values() {
        try {
          yield 1
          yield 2
        } finally {
          closed = true
        }
      }
      const payload = new Payload()
      const mapped = values().map((n) => {
        if (n === 2) throw new Error('map failed')
        return payload
      })
      mapped.next()
      assert.throws(() => mapped.next(), /map failed/)
      assert(closed)
    },
  },
  'iterator-some-early-match': {
    run() {
      let closed = false
      function* buffers() {
        try {
          for (let i = 0; i < 10; i++) yield new Uint8Array(65536).fill(i)
        } finally {
          closed = true
        }
      }
      assert(
        buffers()
          .filter((bytes) => bytes[0] > 0)
          .some((bytes) => bytes[0] === 2),
      )
      assert(closed)
    },
  },
  'iterator-return-during-next': {
    run() {
      let closed = 0
      function* values() {
        try {
          yield 1
          yield 2
        } finally {
          closed++
        }
      }
      const mapped = values().map((value) => {
        assert.throws(() => mapped.return!(), TypeError)
        return value
      })
      mapped.next()
      mapped.return!()
      assert.equal(closed, 1)
    },
  },
}
