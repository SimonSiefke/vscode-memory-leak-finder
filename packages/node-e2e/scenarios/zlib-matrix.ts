import zlib from 'node:zlib'
import { callback, expectError, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}

const input = Buffer.from('hello'.repeat(10_000))
const z = zlib as any
const codecs = [
  ['gzip', 'gunzip', 'Gzip', 'Gunzip'],
  ['deflate', 'inflate', 'Deflate', 'Inflate'],
  ['deflateRaw', 'inflateRaw', 'DeflateRaw', 'InflateRaw'],
  ['gzip', 'unzip', 'Gzip', 'Unzip'],
  ['brotliCompress', 'brotliDecompress', 'BrotliCompress', 'BrotliDecompress'],
  ['zstdCompress', 'zstdDecompress', 'ZstdCompress', 'ZstdDecompress'],
]
for (const [compress, decompress, Compress, Decompress] of codecs) {
  const skip = () => (z[compress] ? undefined : `zlib.${compress} is not available`)
  const add = (name: string, run: () => unknown) => (scenarios[`${decompress}-${name}`] = { skip, run })
  add('sync', () => z[`${decompress}Sync`](z[`${compress}Sync`](input)))
  add('sync-info', () => z[`${compress}Sync`](input, { info: true }))
  add('callback', async () => callback((done) => z[decompress](z[`${compress}Sync`](input), done)))
  add('sync-invalid', () => expectError(() => z[`${decompress}Sync`](Buffer.from('invalid input'))))
  add('callback-invalid', () => expectError(() => callback((done) => z[decompress](Buffer.from('invalid input'), done))))
  add('max-output-length', () =>
    expectError(() => callback((done) => z[decompress](z[`${compress}Sync`](input), { maxOutputLength: 10 }, done))),
  )
  add('stream', async () => {
    const stream = z[`create${Compress}`]()
    stream.end(input)
    await stream.pipe(z[`create${Decompress}`]()).toArray()
  })
  add('stream-create', () => z[`create${Compress}`]())
  add('stream-destroy', async () => {
    const stream = z[`create${Compress}`]()
    stream.write(input)
    stream.destroy()
    await waitForClose(stream)
  })
  add('stream-close', async () => {
    const stream = z[`create${Compress}`]()
    // Closing before the end reports a premature close.
    await new Promise((resolve) => stream.close(resolve))
  })
  add('stream-flush-reset', async () => {
    const stream = z[`create${Compress}`]().on('error', noop).resume()
    stream.write('a')
    await callback((done) => stream.flush(done))
    stream.reset()
    stream.destroy()
    await waitForClose(stream)
  })
  add('stream-invalid', async () => {
    const stream = z[`create${Decompress}`]().on('error', noop)
    stream.end('invalid input')
    await waitForClose(stream)
  })
  add('stream-truncated', async () => {
    const stream = z[`create${Decompress}`]().on('error', noop).resume()
    stream.end(z[`${compress}Sync`](input).subarray(0, 12))
    await waitForClose(stream)
  })
}
scenarios['crc32'] = { run: () => z.crc32?.(input) }
