import { duplexPair, Duplex, finished, PassThrough, Readable, Transform, Writable } from 'node:stream'
import consumers from 'node:stream/consumers'
import promises from 'node:stream/promises'
import { ignoreError, longLivedSignal, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}
const add = (group: string, runs: Record<string, () => unknown>) => {
  for (const [name, run] of Object.entries(runs)) scenarios[`${group}-${name}`] = { run }
}
const pair = duplexPair as () => [Duplex, Duplex]
const quiet = <T extends { on(event: 'error', listener: () => void): T }>(stream: T): T => stream.on('error', noop)

add('duplex-pair', {
  create: () => pair(),
  end: async () => {
    const [a, b] = pair()
    const closed = Promise.all([waitForClose(a), waitForClose(b)])
    a.resume().end('a')
    b.resume().end('b')
    await closed
  },
  destroy: async () => {
    const [a, b] = pair().map(quiet)
    const closed = Promise.all([waitForClose(a), waitForClose(b)])
    a.destroy()
    b.destroy()
    await closed
  },
  'pending-write-destroy': async () => {
    const [a, b] = pair().map(quiet)
    const closed = Promise.all([waitForClose(a), waitForClose(b)])
    a.write(Buffer.alloc(100_000), noop)
    b.destroy()
    a.destroy()
    await closed
  },
})
for (const name of ['text', 'json', 'buffer', 'arrayBuffer', 'blob', 'bytes'] as const) {
  add('consumer', {
    [name]: () => (consumers as any)[name]?.(Readable.from(['1'].map((value) => Buffer.from(value)))),
    [`${name}-web`]: () => (consumers as any)[name]?.(new Blob(['1']).stream()),
    [`${name}-error`]: () =>
      ignoreError(() => (consumers as any)[name]?.(new Readable({ read: noop }).on('error', noop).destroy(new Error('stop')))),
  })
}

// Node.js streams and web streams wrapped in each other, for every way the pair can end.
const { fromWeb: readableFromWeb, toWeb: readableToWeb } = Readable as any
const { fromWeb: writableFromWeb, toWeb: writableToWeb } = Writable as any
const { fromWeb: duplexFromWeb, toWeb: duplexToWeb } = Duplex as any
const webSource = () => ReadableStream.from([Buffer.from('a'), Buffer.from('b')]) as ReadableStream
const options = { signal: longLivedSignal }
add('web', {
  'readable-from-read': () => readableFromWeb(webSource(), options).toArray(),
  'readable-from-destroy': () => waitForClose(quiet(readableFromWeb(webSource(), options)).destroy()),
  'readable-from-destroy-error': () => waitForClose(quiet(readableFromWeb(webSource(), options)).destroy(new Error('stop'))),
  'readable-from-source-error': () =>
    waitForClose(quiet(readableFromWeb(new ReadableStream({ start: (c) => c.error(new Error('stop')) }), options)).resume()),
  'readable-to-read': async () => {
    for await (const _ of readableToWeb(Readable.from([Buffer.from('a')])));
  },
  'readable-to-cancel': () => readableToWeb(new PassThrough()).cancel(),
  'readable-to-source-destroy': async () => {
    const source = quiet(new PassThrough())
    const reader = readableToWeb(source).getReader()
    const read = ignoreError(() => reader.read())
    source.destroy(new Error('stop'))
    await read
  },
  'writable-from-end': async () => {
    const stream = writableFromWeb(new WritableStream(), options)
    stream.end('a')
    await waitForClose(stream)
  },
  'writable-from-destroy': () => waitForClose(quiet(writableFromWeb(new WritableStream(), options)).destroy()),
  'writable-from-sink-error': async () => {
    const stream = quiet(writableFromWeb(new WritableStream({ write: () => Promise.reject(new Error('stop')) }), options))
    stream.write('a')
    await waitForClose(stream)
  },
  'writable-to-close': async () => {
    const writer = writableToWeb(new PassThrough().resume()).getWriter()
    await writer.write(Buffer.from('a'))
    await writer.close()
  },
  'writable-to-abort': () => writableToWeb(quiet(new PassThrough())).abort(),
  'duplex-from-end': async () => {
    const stream = duplexFromWeb(new TransformStream(), options)
    stream.end('a')
    await stream.toArray()
  },
  'duplex-from-destroy': () => waitForClose(quiet(duplexFromWeb(new TransformStream(), options)).destroy()),
  'duplex-to-cancel': async () => {
    const { readable, writable } = duplexToWeb(quiet(new PassThrough()))
    await ignoreError(() => readable.cancel())
    await ignoreError(() => writable.abort())
  },
  'pipeline-mixed': () =>
    (promises.pipeline as any)(webSource(), new PassThrough(), new TransformStream(), new WritableStream(), { signal: longLivedSignal }),
  'finished-readable': async () => {
    const stream = webSource()
    const done = (promises.finished as any)(stream, options)
    for await (const _ of stream);
    await done
  },
  'finished-pending-cleanup': () => (finished as any)(new ReadableStream(), options, noop)(),
  'duplex-from-promise': () => (Duplex as any).from(Promise.resolve('a')).toArray(),
  'duplex-from-blob': () => (Duplex as any).from(new Blob(['a'])).toArray(),
  'duplex-from-function': async () => {
    const stream = (Duplex as any).from(async function* (source: AsyncIterable<unknown>) {
      yield* source
    })
    stream.end('a')
    await stream.toArray()
  },
  'duplex-from-function-destroy': async () => {
    const stream = quiet(
      (Duplex as any).from(async function* (source: AsyncIterable<unknown>) {
        yield* source
      }),
    ) as Duplex
    stream.write('a')
    stream.destroy()
    await waitForClose(stream)
  },
})

// The shared streams outlive every operation, like process.stdout or a socket that is kept open.
const sink = new PassThrough().resume().setMaxListeners(0)
const source = new PassThrough().setMaxListeners(0)
const webSink = new WritableStream()
add('shared', {
  'sink-pipe-source-destroyed': async () => {
    const readable = quiet(new PassThrough())
    readable.pipe(sink, { end: false })
    readable.write('a')
    readable.destroy()
    await waitForClose(readable)
    readable.unpipe(sink)
  },
  'sink-pipe-source-destroyed-no-unpipe': async () => {
    const readable = quiet(new PassThrough())
    readable.pipe(sink, { end: false })
    readable.destroy()
    await waitForClose(readable)
  },
  'sink-pipe-source-error-no-unpipe': async () => {
    const readable = quiet(new PassThrough())
    readable.pipe(sink, { end: false })
    readable.destroy(new Error('stop'))
    await waitForClose(readable)
  },
  'sink-pipeline-generator-no-end': () =>
    (promises.pipeline as any)(
      async function* () {
        yield 'a'
      },
      sink,
      { end: false },
    ),
  'sink-pipeline-source-error-no-end': () =>
    ignoreError(() =>
      (promises.pipeline as any)(
        async function* () {
          throw new Error('stop')
        },
        new PassThrough(),
        new PassThrough(),
        { end: false },
      ),
    ),
  'web-sink-pipe-to-abort': async () => {
    const controller = new AbortController()
    const done = ignoreError(() =>
      new ReadableStream().pipeTo(webSink, { signal: controller.signal, preventAbort: true, preventClose: true }),
    )
    controller.abort()
    await done
  },
  'web-sink-pipe-to-source-error': () =>
    ignoreError(() => new ReadableStream({ start: (c) => c.error(new Error('stop')) }).pipeTo(webSink, { ...options, preventAbort: true })),
  'source-finished-cleanup': () => finished(source, noop)(),
  'source-promises-finished-abort': async () => {
    const controller = new AbortController()
    const done = ignoreError(() => promises.finished(source, { signal: controller.signal }))
    controller.abort()
    await done
  },
  'source-promises-finished-abort-cleanup': async () => {
    const controller = new AbortController()
    const done = ignoreError(() => promises.finished(source, { signal: controller.signal, cleanup: true }))
    controller.abort()
    await done
  },
  'source-compose-destroy': async () => {
    const composed = quiet((new PassThrough() as any).compose(new PassThrough())) as Duplex
    composed.destroy()
    await waitForClose(composed)
  },
  'source-iterator-return': async () => {
    const iterator = source.iterator({ destroyOnReturn: false })
    source.write('a')
    await iterator.next()
    await iterator.return!()
  },
  'source-readable-listener': () => {
    const listener = () => {}
    source.on('readable', listener).off('readable', listener)
  },
  'source-data-listener': () => {
    const listener = () => {}
    source.on('data', listener).off('data', listener)
    source.pause()
  },
  'cork-uncork': () => {
    sink.cork()
    sink.write('a')
    sink.uncork()
  },
})
add('edge', {
  'write-after-end': async () => {
    const stream = quiet(new PassThrough()).resume()
    stream.end()
    stream.write('a', noop)
    await waitForClose(stream)
  },
  'construct-error': () =>
    waitForClose(quiet(new Transform({ construct: (done) => done(new Error('stop')), transform: (c, e, done) => done() }))),
  'destroy-during-construct': () => {
    const stream = quiet(new Writable({ construct: (done) => void setImmediate(done), write: (c, e, done) => done() }))
    stream.destroy()
    return waitForClose(stream)
  },
  'final-error': async () => {
    const stream = quiet(new Writable({ write: (c, e, done) => done(), final: (done) => done(new Error('stop')) }))
    stream.end('a')
    await waitForClose(stream)
  },
  'pending-write-callbacks-destroy': async () => {
    const stream = quiet(new Writable({ write: noop }))
    for (let index = 0; index < 5; index++) stream.write('a', noop)
    stream.destroy()
    await waitForClose(stream)
  },
  'async-iterator-throw': () =>
    ignoreError(async () => {
      for await (const _ of Readable.from(['a', 'b'])) throw new Error('stop')
    }),
  'wrap-legacy': async () => {
    const legacy: any = new PassThrough()
    const stream = new Readable().wrap(legacy)
    legacy.end('a')
    await stream.toArray()
  },
  'set-encoding': async () => {
    const stream = new PassThrough().setEncoding('utf8')
    stream.end(Buffer.from('ä'))
    await stream.toArray()
  },
  unshift: () => {
    const stream = new PassThrough()
    stream.unshift('a')
    return waitForClose(stream.destroy())
  },
})
