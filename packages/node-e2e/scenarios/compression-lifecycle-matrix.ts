import assert from 'node:assert/strict'
import { Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import zlib from 'node:zlib'
import { longLivedSignal, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

const codecs = {
  gzip: zlib.createGzip,
  deflate: zlib.createDeflate,
  raw: zlib.createDeflateRaw,
  brotli: () => zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 2 } }),
  zstd: zlib.createZstdCompress,
}

export const scenarios: Record<string, Scenario> = {}
for (const [codec, create] of Object.entries(codecs)) {
  const skip = () => (typeof create === 'function' ? undefined : codec + ' unavailable')
  const input = () => Readable.from([Buffer.alloc(32768, 1), Buffer.alloc(32768, 2)])
  let sink: Writable
  scenarios[codec + '-reuse'] = {
    skip,
    setup() {
      sink = new Writable({
        write(_chunk, _encoding, done) {
          done()
        },
      })
    },
    async run() {
      await pipeline(input(), create(), sink, { end: false, signal: longLivedSignal })
      assert(sink.writable)
    },
    async teardown() {
      const closed = waitForClose(sink)
      sink.destroy()
      await closed
    },
  }
  scenarios[codec + '-reject'] = {
    skip,
    async run() {
      const encoder = create()
      const destination = new Writable({
        write(_chunk, _encoding, done) {
          done(new Error('sink rejected'))
        },
      })
      await assert.rejects(pipeline(input(), encoder, destination), /sink rejected/)
      assert(encoder.destroyed)
    },
  }
  scenarios[codec + '-abort'] = {
    skip,
    async run() {
      const controller = new AbortController()
      const destination = new Writable({
        write(_chunk, _encoding, done) {
          controller.abort()
          done()
        },
      })
      await assert.rejects(pipeline(input(), create(), destination, { signal: controller.signal }), { name: 'AbortError' })
    },
  }
  scenarios[codec + '-source-error'] = {
    skip,
    async run() {
      const accepted = Promise.withResolvers<void>()
      const encoder = create()
      encoder.once('drain', accepted.resolve)
      async function* chunks() {
        // Force backpressure even if the default high water mark changes.
        yield Buffer.alloc(encoder.writableHighWaterMark + 1)
        await accepted.promise
        throw new Error('incomplete source')
      }
      await assert.rejects(
        pipeline(
          chunks(),
          encoder,
          new Writable({
            write(_c, _e, done) {
              done()
            },
          }),
          { signal: longLivedSignal },
        ),
        /incomplete source/,
      )
    },
  }
}
