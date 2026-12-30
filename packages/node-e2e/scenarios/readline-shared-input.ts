import readline from 'node:readline'
import { PassThrough } from 'node:stream'

export const runtimes = ['node', 'bun']

const input = new PassThrough()
const output = new PassThrough().resume()

// The input and output outlive the interface, like process.stdin and process.stdout.
export const run = () => {
  const prompt = readline.createInterface({ input, output, terminal: true })
  prompt.close()
}
