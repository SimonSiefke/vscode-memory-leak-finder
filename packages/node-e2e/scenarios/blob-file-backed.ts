import { openAsBlob } from 'node:fs'
import { writeFile } from 'node:fs/promises'

export const runtimes = ['node', 'bun']

export const setup = () => writeFile('file.txt', 'hello')

// Fails with SIGSEGV on Node.js 24 to 28: taking a heap snapshot crashes after a file-backed Blob was read and collected.
export const run = async () => {
  const blob = await openAsBlob('file.txt')
  await blob.text()
}
