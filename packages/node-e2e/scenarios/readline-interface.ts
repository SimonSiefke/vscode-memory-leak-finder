import { once } from 'node:events'
import readline from 'node:readline'
import readlinePromises from 'node:readline/promises'
import { PassThrough } from 'node:stream'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const run = async () => {
  const input = new PassThrough()
  const lines = readline.createInterface({ input, signal, crlfDelay: Infinity })
  input.end('one\ntwo\n')
  for await (const _ of lines);
  const terminalInput = new PassThrough()
  const prompt = readlinePromises.createInterface({ input: terminalInput, output: new PassThrough().resume(), terminal: true, signal })
  const answer = prompt.question('name? ', { signal })
  terminalInput.write('a\n')
  await answer
  const closed = once(prompt, 'close')
  prompt.close()
  await closed
}
