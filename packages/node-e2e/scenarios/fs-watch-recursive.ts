import { once } from 'node:events'
import { mkdirSync, watch } from 'node:fs'
import { writeFile } from 'node:fs/promises'

export const runtimes = ['node', 'bun']

let cycle = 0

export const setup = () => {
  mkdirSync('watched/nested/deep', { recursive: true })
}

export const run = async () => {
  const watcher = watch('watched', { recursive: true })
  const change = once(watcher, 'change')
  await writeFile('watched/nested/deep/file.txt', String(cycle++))
  await change
  const closed = once(watcher, 'close')
  watcher.close()
  await closed
}
