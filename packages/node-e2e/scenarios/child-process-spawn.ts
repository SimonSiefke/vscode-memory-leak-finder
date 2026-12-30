import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { promisify } from 'node:util'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

// The long-lived signal is never aborted, so exited processes must remove their listeners from it.
export const run = async () => {
  const child = spawn(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { signal, timeout: 300_000 })
  child.stdout.resume()
  child.stdin.end('hello')
  await once(child, 'close')
  await promisify(execFile)(process.execPath, ['-e', '1'], { signal, timeout: 300_000 })
}
