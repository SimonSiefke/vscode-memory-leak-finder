import { once } from 'node:events'
import { mkdirSync, watch } from 'node:fs'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const setup = () => {
  mkdirSync('watched')
}

export const run = async () => {
  const watcher = watch('watched', { signal })
  const closed = once(watcher, 'close')
  watcher.close()
  await closed
}
