import { PassThrough, Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { ignoreError, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Many short-lived sources write to one destination that stays open, like stdout or a log file.
export const scenarios: Record<string, Scenario> = {}

const add = (name: string, run: (destination: Writable) => unknown) => {
  const destination = new Writable({ write: (_chunk, _encoding, done) => done() }).setMaxListeners(0)
  scenarios[name] = { run: () => run(destination) }
}
const createFailing = () =>
  new Readable({
    read() {
      this.destroy(new Error('expected'))
    },
  })

add('pipe-end', async (destination) => {
  const source = new PassThrough()
  source.pipe(destination, { end: false })
  source.end('a')
  await waitForClose(source)
})
add('pipe-unpipe', (destination) => {
  const source = new PassThrough()
  source.pipe(destination)
  source.unpipe(destination)
})
add('pipe-source-destroyed', async (destination) => {
  const source = new PassThrough()
  source.pipe(destination)
  source.destroy()
  await waitForClose(source)
})
add('pipe-source-error', async (destination) => {
  const source = createFailing().on('error', noop)
  source.pipe(destination)
  await waitForClose(source)
})
add('pipeline', async (destination) => {
  await pipeline(Readable.from(['a']), destination, { end: false })
})
add('pipeline-transform', async (destination) => {
  await pipeline(Readable.from(['a']), new PassThrough(), destination, { end: false })
})
add('pipeline-generator', async (destination) => {
  const generate = async function* () {
    yield 'a'
  }
  await pipeline(generate, destination, { end: false })
})
add('pipeline-source-error', async (destination) => {
  await ignoreError(() => pipeline(createFailing(), destination, { end: false }))
})
add('pipeline-abort', async (destination) => {
  const controller = new AbortController()
  const promise = ignoreError(() => pipeline(new PassThrough(), destination, { end: false, signal: controller.signal }))
  controller.abort()
  await promise
})
