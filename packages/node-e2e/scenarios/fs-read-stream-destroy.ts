import { once } from 'node:events'
import { createReadStream } from 'node:fs'
import { writeFile } from 'node:fs/promises'

export const runtimes = ['node', 'bun']

export const setup = () => writeFile('input.txt', 'x'.repeat(200_000))

export const run = async () => {
  const stream = createReadStream('input.txt')
  await once(stream, 'data')
  stream.destroy()
  await once(stream, 'close')
}
