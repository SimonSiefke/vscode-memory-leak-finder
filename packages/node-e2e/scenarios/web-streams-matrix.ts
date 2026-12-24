import { ignoreError, longLivedSignal } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['other-transfer']

export const scenarios: Record<string, Scenario> = {}

const sources: Record<string, () => ReadableStream<any>> = {
  default: () =>
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(10))
        controller.enqueue(new Uint8Array(10))
        controller.close()
      },
    }),
  byte: () =>
    new ReadableStream({
      type: 'bytes',
      start(controller) {
        controller.enqueue(new Uint8Array(10))
        controller.enqueue(new Uint8Array(10))
        controller.close()
      },
    }),
  pending: () => new ReadableStream({ pull: () => new Promise(() => {}) }),
  from: () => ReadableStream.from([new Uint8Array(10)]) as ReadableStream,
  error: () => new ReadableStream({ start: (controller) => controller.error(new Error('stop')) }),
  blob: () => new Blob(['hello']).stream(),
}
const operations: Record<string, (stream: ReadableStream<any>) => unknown> = {
  create: (stream) => stream,
  cancel: (stream) => stream.cancel(),
  'reader-cancel': (stream) => stream.getReader().cancel(),
  'reader-release': async (stream) => {
    const reader = stream.getReader()
    const read = ignoreError(() => reader.read())
    reader.releaseLock()
    await read
  },
  'tee-cancel': async (stream) => {
    const [a, b] = stream.tee()
    await Promise.all([a.cancel(), b.cancel()])
  },
  'pipe-to-abort': async (stream) => {
    const controller = new AbortController()
    const done = ignoreError(() => stream.pipeTo(new WritableStream(), { signal: controller.signal }))
    controller.abort()
    await done
  },
  'pipe-through-cancel': (stream) => stream.pipeThrough(new TransformStream(), { signal: longLivedSignal }).cancel(),
  'iterator-return': (stream) => stream.values().return!(),
}
const complete: typeof operations = {
  'read-all': async (stream) => {
    for await (const _ of stream);
  },
  'pipe-to-signal': (stream) => stream.pipeTo(new WritableStream(), { signal: longLivedSignal }),
  'pipe-to-prevent-close': async (stream) => {
    const writable = new WritableStream()
    await stream.pipeTo(writable, { preventClose: true, signal: longLivedSignal })
    await writable.abort()
  },
  'tee-read': async (stream) => {
    const [a, b] = stream.tee()
    await Promise.all([new Response(a).arrayBuffer(), new Response(b).arrayBuffer()])
  },
  'pipe-through-read': (stream) => new Response(stream.pipeThrough(new TransformStream(), { signal: longLivedSignal })).arrayBuffer(),
}
for (const [source, create] of Object.entries(sources)) {
  for (const [name, run] of Object.entries({ ...operations, ...(source === 'pending' || source === 'error' ? {} : complete) })) {
    scenarios[`${source}-${name}`] = { run: () => ignoreError(() => run(create())) }
  }
}
const sink = new WritableStream()
const other: Record<string, () => unknown> = {
  'byob-read': async () => {
    const reader = sources.byte().getReader({ mode: 'byob' })
    await reader.read(new Uint8Array(5))
    await reader.cancel()
  },
  'writer-close': async () => {
    const writer = new WritableStream().getWriter()
    await writer.write('a')
    await writer.close()
  },
  'writer-abort': () => new WritableStream().getWriter().abort(),
  'long-lived-sink': () => sources.default().pipeTo(sink, { preventClose: true, signal: longLivedSignal }),
  'long-lived-sink-writer': async () => {
    const writer = sink.getWriter()
    await writer.write('a')
    writer.releaseLock()
  },
  'transform-terminate': async () => {
    const transform = new TransformStream({ start: (controller) => controller.terminate() })
    await ignoreError(() => transform.readable.getReader().read())
  },
  'text-encoder': () =>
    new Response(new Blob(['a']).stream().pipeThrough(new TextDecoderStream()).pipeThrough(new TextEncoderStream())).text(),
  transfer: async () => {
    const stream = new ReadableStream({ start: (controller) => controller.close() })
    const clone = structuredClone(stream, { transfer: [stream] })
    for await (const _ of clone);
  },
}
for (const [name, run] of Object.entries(other)) scenarios[`other-${name}`] = { run }
for (const format of ['gzip', 'deflate', 'deflate-raw'] as const) {
  scenarios[`compression-${format}-round-trip`] = {
    run: () =>
      new Response(
        new Blob(['hello']).stream().pipeThrough(new CompressionStream(format)).pipeThrough(new DecompressionStream(format)),
      ).text(),
  }
  scenarios[`compression-${format}-cancel`] = {
    run: () => new Blob(['hello']).stream().pipeThrough(new CompressionStream(format)).cancel(),
  }
  scenarios[`compression-${format}-invalid`] = {
    run: () => ignoreError(() => new Response(new Blob(['invalid']).stream().pipeThrough(new DecompressionStream(format))).text()),
  }
}
