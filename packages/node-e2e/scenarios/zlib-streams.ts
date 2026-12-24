import { promisify } from 'node:util'
import zlib from 'node:zlib'
import { once } from 'node:events'

export const runtimes = ['node', 'bun']

const input = Buffer.from('hello'.repeat(10_000))

export const run = async () => {
  await promisify(zlib.gunzip)(await promisify(zlib.gzip)(input))
  await promisify(zlib.brotliDecompress)(await promisify(zlib.brotliCompress)(input))
  await promisify(zlib.zstdDecompress)(await promisify(zlib.zstdCompress)(input))
  const gzip = zlib.createGzip()
  gzip.write(input)
  gzip.destroy()
  await once(gzip, 'close')
}
