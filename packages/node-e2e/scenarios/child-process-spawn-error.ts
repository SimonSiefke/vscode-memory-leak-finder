import { spawn } from 'node:child_process'
import { once } from 'node:events'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const run = async () => {
  const child = spawn('./does-not-exist', { signal, timeout: 300_000 })
  await once(child, 'error')
}
