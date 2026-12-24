import { unwatchFile, watchFile, writeFileSync } from 'node:fs'

export const runtimes = ['node', 'bun']

export const setup = () => writeFileSync('file.txt', 'x')

export const run = () => {
  const listener = () => {}
  watchFile('file.txt', { interval: 50 }, listener)
  unwatchFile('file.txt', listener)
}
