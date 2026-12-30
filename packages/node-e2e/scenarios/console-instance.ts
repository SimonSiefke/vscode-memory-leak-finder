import { Console } from 'node:console'
import { PassThrough } from 'node:stream'

export const runtimes = ['node', 'bun']

export const run = () => {
  const stream = new PassThrough().resume()
  const console = new Console({ stdout: stream, stderr: stream })
  console.time('a')
  console.group('b')
  console.table([{ a: 1 }])
  console.groupEnd()
  console.timeEnd('a')
}
