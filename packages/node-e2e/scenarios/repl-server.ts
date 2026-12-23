import { once } from 'node:events'
import repl from 'node:repl'
import { PassThrough } from 'node:stream'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const input = new PassThrough()
  const server = repl.start({ input, output: new PassThrough().resume(), terminal: false })
  input.write('1 + 1\n')
  input.end()
  await once(server, 'exit')
}
