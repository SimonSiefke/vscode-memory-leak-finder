import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Writable } from 'node:stream'
import type { BroadcastResult, Writer } from 'node:stream/iter'
import { longLivedSignal } from '../src/helpers.ts'
import type { Scenarios } from '../src/types.ts'

const iter = process.getBuiltinModule('node:stream/iter') as typeof import('node:stream/iter')
const skip = () => (iter ? undefined : 'node:stream/iter needs --experimental-stream-iter')
// Earlier experimental implementations use chunk counts or leave pending reads
// and writes unsettled on cancellation. Node 24 received the byte budgets as a backport.
const [major, minor] = process.versions.node.split('.').map(Number)
const skipLegacy = () => {
  if (!iter) return skip()
  if ((major === 24 && minor >= 22) || (major === 26 && minor >= 12) || major > 26) return undefined
  return 'needs stream/iter byte budgets and cancellation support'
}
const budget = 16384
let channel: BroadcastResult
let sink: Writable
let writer: Writer
let drain: () => void

async function* batches() {
  yield [new Uint8Array([1])]
  yield [new Uint8Array([2])]
}

export const scenarios: Scenarios = {
  'push-abort-during-end': {
    skip: skipLegacy,
    async run() {
      const controller = new AbortController()
      const { writer } = iter.push({ signal: controller.signal })
      assert(writer.writeSync(new Uint8Array(8192)))
      const end = writer.end()
      controller.abort()
      await assert.rejects(end, { name: 'AbortError' })
    },
  },
  'push-drop-oldest': {
    skip: skipLegacy,
    async run() {
      const { writer, readable } = iter.push({ budget, backpressure: 'drop-oldest' })
      for (let i = 0; i < 16; i++) await writer.write(new Uint8Array(budget).fill(i))
      const [bytes] = await Promise.all([iter.bytes(readable), writer.end()])
      assert.equal(bytes.length, budget)
      assert.equal(bytes[0], 15)
    },
  },
  'broadcast-return-pending': {
    skip: skipLegacy,
    setup() {
      channel = iter.broadcast()
    },
    async run() {
      const reader = channel.broadcast.push()[Symbol.asyncIterator]()
      const reads = [reader.next(), reader.next()]
      await reader.return!()
      assert((await Promise.all(reads)).every((result) => result.done))
      assert.equal(channel.broadcast.consumerCount, 0)
    },
    teardown() {
      channel.broadcast.cancel()
    },
  },
  'broadcast-late-consumer': {
    skip,
    async run() {
      const { writer, broadcast } = iter.broadcast()
      assert(writer.writeSync(new Uint8Array(8192)))
      writer.fail(new Error('broadcast failed'))
      const reader = broadcast.push()[Symbol.asyncIterator]()
      assert(!(await reader.next()).done)
      await assert.rejects(reader.next(), /broadcast failed/)
      await reader.return!()
      broadcast[Symbol.dispose]()
    },
  },
  'share-slow-consumer': {
    skip: skipLegacy,
    async run() {
      const source = iter.share([[new Uint8Array(budget)], [new Uint8Array(budget)]], { budget })
      const slow = source.pull()[Symbol.asyncIterator]()
      const fast = source.pull()[Symbol.asyncIterator]()
      await fast.next()
      const pending = fast.next()
      await slow.return!()
      assert(!(await pending).done)
      assert((await fast.next()).done)
      assert.equal(source.consumerCount, 0)
      source.cancel()
    },
  },
  'merge-sibling-error': {
    skip: skipLegacy,
    async run() {
      const started = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const cleaned = Promise.withResolvers<void>()
      async function* sibling() {
        try {
          started.resolve()
          await release.promise
          yield [new Uint8Array(1)]
        } finally {
          cleaned.resolve()
        }
      }
      async function* failing() {
        await started.promise
        throw new Error('merge failed')
      }
      const reader = iter.merge(sibling(), failing())[Symbol.asyncIterator]()
      try {
        await assert.rejects(reader.next(), /merge failed/)
      } finally {
        release.resolve()
      }
      await cleaned.promise
    },
  },
  'duplex-crossed-writes': {
    skip: skipLegacy,
    async run() {
      const controller = new AbortController()
      const [a, b] = iter.duplex({ signal: controller.signal })
      for (const peer of [a, b]) assert(peer.writer.writeSync(new Uint8Array(budget)))
      const writes = [a.writer.write('b'), b.writer.write('b')]
      const error = new Error('duplex stopped')
      controller.abort(error)
      await Promise.all(writes.map((write) => assert.rejects(write, /duplex stopped/)))
      for (const peer of [a, b]) await assert.rejects(iter.bytes(peer.readable), /duplex stopped/)
    },
  },
  'bytes-limit-exceeded': {
    skip,
    async run() {
      let cleaned = false
      async function* source() {
        try {
          yield* batches()
        } finally {
          cleaned = true
        }
      }
      await assert.rejects(iter.bytes(source(), { limit: 1, signal: longLivedSignal }), { code: 'ERR_OUT_OF_RANGE' })
      assert(cleaned)
    },
  },
  'pipe-prevent-fail': {
    skip,
    async run() {
      const { writer, readable } = iter.push()
      const options = { preventFail: true, preventClose: true, signal: longLivedSignal }
      await assert.rejects(
        iter.pipeTo(
          batches(),
          () => {
            throw new Error('transform failed')
          },
          writer,
          options,
        ),
        /transform failed/,
      )
      const [bytes] = await Promise.all([iter.bytes(readable), iter.pipeTo(batches(), writer, { signal: longLivedSignal })])
      assert.deepEqual([...bytes], [1, 2])
    },
  },
  'classic-writer-queued-abort': {
    skip: () =>
      typeof iter?.fromWritable === 'function' && (major > 26 || (major === 26 && minor >= 14))
        ? undefined
        : 'queued writer cancellation requires a newer stream/iter',
    setup() {
      sink = new Writable({
        highWaterMark: 1,
        write(_data, _encoding, done) {
          drain = done
        },
      })
      writer = iter.fromWritable(sink)
    },
    async run() {
      const controller = new AbortController()
      const drained = once(sink, 'drain')
      const first = writer.write('a')
      const queued = writer.write('b', { signal: controller.signal })
      controller.abort()
      try {
        await assert.rejects(queued, { name: 'AbortError' })
      } finally {
        drain()
        await Promise.all([first, drained])
      }
    },
    async teardown() {
      await writer.end()
    },
  },
}
