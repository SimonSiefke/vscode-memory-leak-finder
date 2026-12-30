import { expect, test } from '@jest/globals'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { download } from '../src/parts/Download/Download.ts'

const withServer = async (statusCode: number, body: string, fn: (url: string) => Promise<void>): Promise<void> => {
  const server = createServer((request, response) => {
    response.writeHead(statusCode, { 'Content-Type': 'text/plain' })
    response.end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  try {
    await fn(`http://127.0.0.1:${port}/main.js.map`)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

test('download writes the response body to the output file', async () => {
  const tmpDir = await mkdtemp(join(tmpdir(), 'network-worker-download-'))
  const outFile = join(tmpDir, 'main.js.map')
  try {
    await withServer(200, '{"version":3}', async (url) => {
      await download('main.js.map', url, outFile)
    })
    expect(await readFile(outFile, 'utf8')).toBe('{"version":3}')
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('download does not leave an output file behind when the server returns 404', async () => {
  const tmpDir = await mkdtemp(join(tmpdir(), 'network-worker-download-'))
  const outFile = join(tmpDir, 'main.js.map')
  try {
    await withServer(404, 'The requested content does not exist.', async (url) => {
      await expect(download('main.js.map', url, outFile)).rejects.toThrow('status code 404')
    })
    expect(existsSync(outFile)).toBe(false)
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})
