import { compose, Duplex, PassThrough, Readable } from 'node:stream'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const upper = Duplex.from(async function* (source: AsyncIterable<Buffer>) {
    for await (const chunk of source) yield String(chunk).toUpperCase()
  })
  const composed = compose(new PassThrough(), upper) as Duplex
  await Readable.from(['a', 'b']).pipe(composed).toArray()
  await Readable.from(['a', 'b']).pipe(new PassThrough()).toArray()
}
