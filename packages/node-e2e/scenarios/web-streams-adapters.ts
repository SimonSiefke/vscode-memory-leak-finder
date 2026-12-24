import { Duplex, PassThrough, Readable, Writable } from 'node:stream'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const web = Readable.toWeb(Readable.from(['a', 'b']))
  await Readable.fromWeb(web as any).toArray()
  const writer = (Writable.toWeb(new PassThrough().resume()) as WritableStream).getWriter()
  await writer.write('a')
  await writer.close()
  const pair = Duplex.toWeb(new PassThrough())
  await Promise.all([(pair.readable as ReadableStream).cancel(), (pair.writable as WritableStream).abort().catch(() => {})])
}
