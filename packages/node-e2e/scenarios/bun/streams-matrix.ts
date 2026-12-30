import { expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const text = 'x'.repeat(10_000)
const bytes = () => new TextEncoder().encode(text)
const sources: Record<string, () => ReadableStream> = {
  enqueue: () =>
    new ReadableStream<any>({
      start(controller) {
        controller.enqueue(bytes())
        controller.enqueue(bytes())
        controller.close()
      },
    }),
  pull: () => {
    let count = 0
    return new ReadableStream<any>({
      async pull(controller) {
        await Bun.sleep(0)
        if (count++ === 3) controller.close()
        else controller.enqueue(bytes())
      },
    })
  },
  'byte-stream': () => {
    let count = 0
    return new ReadableStream<any>({
      type: 'bytes',
      pull(controller) {
        controller.enqueue(bytes())
        if (count++ === 3) controller.close()
      },
    })
  },
  direct: () =>
    new ReadableStream<any>({
      type: 'direct',
      pull(controller: any) {
        controller.write(text)
        controller.close()
      },
    } as any),
  'direct-async': () =>
    new ReadableStream<any>({
      type: 'direct',
      async pull(controller: any) {
        controller.write(text)
        await controller.flush()
        await Bun.sleep(0)
        controller.write(text)
        controller.end()
      },
    } as any),
  'direct-throws': () =>
    new ReadableStream<any>({
      type: 'direct',
      pull(controller: any) {
        controller.write(text)
        throw new Error('expected')
      },
    } as any),
  'direct-rejects': () =>
    new ReadableStream<any>({
      type: 'direct',
      async pull(controller: any) {
        controller.write(text)
        await Bun.sleep(0)
        throw new Error('expected')
      },
    } as any),
  blob: () => new Blob([text]).stream(),
  response: () => new Response(text).body!,
  'response-generator': () =>
    new Response(async function* () {
      yield text
      await Bun.sleep(0)
      yield text
    } as any).body!,
  transform: () => new Blob([text]).stream().pipeThrough(new TransformStream()),
  gzip: () => new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')),
  'text-decoder': () =>
    new Blob([text])
      .stream()
      .pipeThrough(new TextDecoderStream() as any)
      .pipeThrough(new TextEncoderStream()),
  error: () =>
    new ReadableStream<any>({
      async pull(controller) {
        await Bun.sleep(0)
        controller.error(new Error('expected'))
      },
    }),
}
const consumers: Record<string, (stream: ReadableStream) => unknown> = {
  text: (stream) => Bun.readableStreamToText(stream),
  bytes: (stream) => Bun.readableStreamToBytes(stream),
  'array-buffer': (stream) => Bun.readableStreamToArrayBuffer(stream),
  blob: (stream) => Bun.readableStreamToBlob(stream),
  array: (stream) => Bun.readableStreamToArray(stream),
  json: (stream) => Bun.readableStreamToJSON(stream),
  'stream-text': (stream) => (stream as any).text(),
  response: (stream) => new Response(stream).arrayBuffer(),
  iterate: async (stream) => {
    for await (const _ of stream);
  },
  'iterate-break': async (stream) => {
    for await (const _ of stream) break
  },
  cancel: (stream) => stream.cancel(),
  'reader-cancel': async (stream) => {
    const reader = stream.getReader()
    await reader.read()
    await reader.cancel(new Error('expected'))
  },
  'reader-release': async (stream) => {
    const reader = stream.getReader()
    await reader.read()
    reader.releaseLock()
  },
  'read-many': async (stream) => {
    const reader: any = stream.getReader()
    await reader.readMany()
    await reader.cancel()
  },
  tee: (stream) => Promise.all(stream.tee().map((branch) => new Response(branch).text())),
  'tee-cancel-one': async (stream) => {
    const [a, b] = stream.tee()
    const canceled = a.cancel()
    await new Response(b).text()
    await canceled
  },
  'pipe-to': (stream) => stream.pipeTo(new WritableStream({ write: noop })),
  'pipe-to-failing': (stream) =>
    expectError(() =>
      stream.pipeTo(
        new WritableStream({
          write() {
            throw new Error('expected')
          },
        }),
      ),
    ),
  write: (stream) => Bun.write('stream-output.txt', new Response(stream)),
  unused: noop,
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
for (const [source, create] of Object.entries(sources)) {
  for (const [consumer, consume] of Object.entries(consumers)) {
    // Several combinations fail on purpose, for example text that is not JSON.
    add(`${source}-${consumer}`, async () => {
      try {
        await consume(create())
      } catch {}
    })
  }
}
add('array-buffer-sink', () => {
  const sink = new Bun.ArrayBufferSink()
  sink.start({ asUint8Array: true, highWaterMark: 1024 })
  sink.write(text)
  sink.write(bytes())
  sink.end()
})
add('array-buffer-sink-stream', () => {
  const sink = new Bun.ArrayBufferSink()
  sink.start({ stream: true })
  sink.write(text)
  sink.flush()
  sink.end()
})
add('array-buffer-sink-not-ended', () => {
  const sink = new Bun.ArrayBufferSink()
  sink.start({ stream: true })
  sink.write(text)
})
add('concat-array-buffers', () => Bun.concatArrayBuffers([bytes(), bytes()]))
add('peek', async () => {
  const promise = Bun.sleep(0)
  Bun.peek(promise)
  Bun.peek.status(promise)
  await promise
})

const compression = ['gzipSync', 'deflateSync', 'zstdCompressSync']
const decompression = ['gunzipSync', 'inflateSync', 'zstdDecompressSync']
compression.forEach((name, index) => {
  add(`compress-${name}`, () => Bun[decompression[index]](Bun[name](bytes())))
  add(`decompress-invalid-${decompression[index]}`, () => expectError(() => Bun[decompression[index]](bytes())))
  add(`compress-libdeflate-${name}`, () => Bun[name](bytes(), { library: 'libdeflate', level: 9 }))
})
add('zstd-async', async () => Bun.zstdDecompress(await Bun.zstdCompress(text, { level: 5 })))
add('zstd-async-invalid', () => expectError(() => Bun.zstdDecompress(bytes())))

const createArchive = (options?: any) => new Bun.Archive({ 'a.txt': text, 'b/c.bin': bytes(), 'd.blob': new Blob([text]) }, options)
for (const [name, options] of Object.entries({ tar: undefined, gzip: { compress: 'gzip' }, zip: { format: 'zip' } })) {
  add(`archive-${name}-bytes`, () => createArchive(options).bytes())
  add(`archive-${name}-blob`, () => createArchive(options).blob())
  add(`archive-${name}-files`, async () => {
    const archive = new Bun.Archive(await createArchive(options).bytes())
    for (const file of (await archive.files()).values()) await file.text()
  })
  add(`archive-${name}-files-glob`, async () => new Bun.Archive(await createArchive(options).bytes()).files('*.txt'))
  add(`archive-${name}-extract`, async () => new Bun.Archive(await createArchive(options).bytes()).extract(`extract-${name}`))
  add(`archive-${name}-write`, () => Bun.Archive.write(`archive-${name}`, createArchive(options)))
  add(`archive-${name}-truncated`, () =>
    ignore(async () => new Bun.Archive((await createArchive(options).bytes()).subarray(0, 700)).files()),
  )
}
const ignore = async (start: () => unknown) => {
  try {
    await start()
  } catch {}
}
add('archive-unused', () => void createArchive())
add('archive-invalid', () => ignore(() => new Bun.Archive(new Uint8Array(1000).fill(1)).files()))
add('archive-missing-file', () => expectError(() => new Bun.Archive({ a: Bun.file('missing') }).bytes()))
add('archive-extract-failing', () => expectError(() => createArchive().extract('/proc/missing')))
