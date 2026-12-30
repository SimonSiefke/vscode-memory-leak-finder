import { PassThrough, Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const controller = new AbortController()
  const source = new Readable({ read() {} })
  source.push('hello')
  const done = pipeline(source, new PassThrough(), new Writable({ write: (chunk, encoding, callback) => callback() }), {
    signal: controller.signal,
  }).catch(() => {})
  controller.abort()
  await done
}
