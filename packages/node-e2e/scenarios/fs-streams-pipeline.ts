import { createReadStream, createWriteStream } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const setup = () => writeFile('input.txt', 'x'.repeat(200_000))

export const run = () => pipeline(createReadStream('input.txt', { signal }), createWriteStream('output.txt', { signal }), { signal })
