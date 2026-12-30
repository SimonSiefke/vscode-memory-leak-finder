import { addAbortSignal, compose, Duplex, finished, PassThrough, pipeline, Readable, Transform, Writable } from 'node:stream'
import promises from 'node:stream/promises'
import { callback, ignoreError, longLivedSignal, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}

const types: Record<string, () => any> = {
  readable: () => new Readable({ read() {} }),
  'readable-from': () => Readable.from(['a', 'b', 'c']),
  writable: () => new Writable({ write: (chunk, encoding, done) => done() }),
  duplex: () => new Duplex({ read() {}, write: (chunk, encoding, done) => done() }),
  'duplex-pair': () => (Duplex as any).from({ readable: Readable.from(['a']), writable: new PassThrough() }),
  transform: () => new Transform({ transform: (chunk, encoding, done) => done(null, chunk) }),
  'pass-through': () => new PassThrough(),
  'object-mode': () => new PassThrough({ objectMode: true, highWaterMark: 1 }),
}
const finish = (stream: any) => {
  if (stream instanceof Writable || typeof stream.end === 'function') stream.end()
  if (stream.readable && !stream.readableEnded) {
    if (typeof stream.push === 'function' && !(stream instanceof Transform) && stream.read.name === 'read') stream.push(null)
    stream.resume()
  }
}
const operations: Record<string, (stream: any) => unknown> = {
  create: noop,
  end: async (stream) => {
    finish(stream)
    await ignoreError(() => promises.finished(stream, { signal: AbortSignal.timeout(1) }))
  },
  destroy: (stream) => waitForClose(stream.on('error', noop).destroy()),
  'destroy-error': (stream) => waitForClose(stream.on('error', noop).destroy(new Error('stop'))),
  'finished-cleanup': (stream) => finished(stream, { signal: longLivedSignal }, noop)(),
  'finished-destroy': async (stream) => {
    const done = ignoreError(() => promises.finished(stream, { signal: longLivedSignal, cleanup: true }))
    stream.destroy()
    await done
  },
  'abort-signal-destroy': (stream) => waitForClose(addAbortSignal(longLivedSignal, stream).on('error', noop).destroy()),
  'abort-signal-abort': async (stream) => {
    const controller = new AbortController()
    addAbortSignal(controller.signal, stream).on('error', noop)
    controller.abort()
    await waitForClose(stream)
  },
  'pipeline-abort': async (stream) => {
    const controller = new AbortController()
    const streams = stream.readable ? [stream, new PassThrough().resume()] : [new PassThrough(), stream]
    const done = ignoreError(() => (promises.pipeline as any)(streams, { signal: controller.signal }))
    controller.abort()
    await done
  },
  'pipeline-destroy': async (stream) => {
    const streams = stream.readable ? [stream, new PassThrough().resume()] : [new PassThrough(), stream]
    const done = ignoreError(() => (promises.pipeline as any)(streams, { signal: longLivedSignal }))
    stream.destroy()
    await done
  },
}
for (const [type, create] of Object.entries(types)) {
  for (const [operation, run] of Object.entries(operations)) {
    scenarios[`${type}-${operation}`] = { run: () => run(create()) }
  }
}

// Operators check the signal between chunks, so the source has to keep producing some.
const endless = () =>
  new Readable({
    objectMode: true,
    read() {
      setImmediate(() => this.push('a'))
    },
  })

const operators: Record<string, (stream: any, options: any) => any> = {
  map: (stream, options) => stream.map((x: any) => x, options).toArray(),
  filter: (stream, options) => stream.filter(() => true, options).toArray(),
  'for-each': (stream, options) => stream.forEach(noop, options),
  some: (stream, options) => stream.some(() => true, options),
  find: (stream, options) => stream.find(() => true, options),
  every: (stream, options) => stream.every(() => false, options),
  'flat-map': (stream, options) => stream.flatMap((x: any) => [x, x], options).toArray(),
  drop: (stream, options) => stream.drop(1, options).toArray(),
  take: (stream, options) => stream.take(1, options).toArray(),
  reduce: (stream, options) => stream.reduce((a: any, b: any) => a + b, '', options),
  'to-array': (stream, options) => stream.toArray(options),
  compose: (stream, options) =>
    stream
      .compose(async function* (source: any) {
        yield* source
      }, options)
      .toArray(),
}
for (const [name, run] of Object.entries(operators)) {
  scenarios[`operator-${name}`] = { run: () => run(Readable.from(['a', 'b', 'c']), { signal: longLivedSignal, concurrency: 2 }) }
  scenarios[`operator-${name}-abort`] = {
    async run() {
      const controller = new AbortController()
      const done = ignoreError(() => run(endless(), { signal: controller.signal }))
      controller.abort()
      await done
    },
  }
}

// One side outlives the other, like process.stdin or process.stdout.
const source = new PassThrough()
const sink = new PassThrough().resume()
source.setMaxListeners(0)
sink.setMaxListeners(0)
const longLived: Record<string, () => unknown> = {
  'pipe-to-sink': () => waitForClose(Readable.from(['a']).pipe(new PassThrough()).on('end', noop).resume()),
  'pipe-no-end-sink': async () => {
    const readable = Readable.from(['a'])
    readable.pipe(sink, { end: false })
    await waitForClose(readable)
  },
  'source-pipe-unpipe': () => {
    const target = new PassThrough()
    source.pipe(target)
    source.unpipe(target)
  },
  'source-pipe-destroyed-target': async () => {
    const target = new PassThrough()
    source.pipe(target)
    target.destroy()
    await waitForClose(target)
  },
  'pipeline-no-end-sink': () => promises.pipeline(Readable.from(['a']), sink, { end: false }),
  'finished-sink-cleanup': () => finished(sink, noop)(),
  'source-iterate-no-destroy': async () => {
    source.write('a')
    for await (const _ of source.iterator({ destroyOnReturn: false })) break
  },
  'pipeline-callback': () => callback((done) => pipeline(Readable.from(['a']), new PassThrough().resume(), done as any)),
  'compose-functions': async () => {
    const composed: any = compose(
      async function* (chunks: any) {
        yield* chunks
      } as any,
      new PassThrough(),
    )
    composed.end('a')
    await composed.toArray()
  },
  'compose-destroy': async () => {
    const composed: any = compose(new PassThrough(), new PassThrough())
    composed.on('error', noop).destroy()
    await waitForClose(composed)
  },
}
for (const [name, run] of Object.entries(longLived)) scenarios[`long-lived-${name}`] = { run }
