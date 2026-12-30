import { mkdirSync } from 'node:fs'
import { watch, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const setup = () => {
  mkdirSync('watched')
}

export const run = async () => {
  const written = delay(20).then(() => writeFile('watched/file.txt', 'x'))
  for await (const _ of watch('watched', { signal })) break
  await written
}
