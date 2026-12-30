import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib'
import { listen, longLivedSignal, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

const raw = Buffer.alloc(64 * 1024, 65)
const encodings = {
  identity: ['identity', () => raw],
  gzip: ['gzip', () => gzipSync(raw)],
  deflate: ['deflate', () => deflateSync(raw)],
  brotli: ['br', () => brotliCompressSync(raw)],
  stacked: ['gzip, br', () => brotliCompressSync(gzipSync(raw))],
} as const

type Consumer = (response: Response, outgoing: http.ServerResponse, controller: AbortController) => Promise<void>

const exchange = (encoding: string, encode: () => Buffer, complete: boolean, consume: Consumer): Scenario => {
  let server: http.Server
  let url: string
  let body: Buffer
  return {
    async setup() {
      body = encode()
      server = http.createServer()
      url = 'http://127.0.0.1:' + (await listen(server))
    },
    async run() {
      const controller = new AbortController()
      const request = once(server, 'request')
      const pending = fetch(url, { signal: complete ? longLivedSignal : controller.signal })
      const [, outgoing] = (await request) as [http.IncomingMessage, http.ServerResponse]
      const closed = waitForClose(outgoing)
      outgoing.writeHead(200, { 'content-length': body.length, 'content-encoding': encoding })
      if (complete) outgoing.end(body)
      else outgoing.write(body.subarray(0, body.length >> 1))
      try {
        await consume(await pending, outgoing, controller)
      } finally {
        if (!outgoing.writableEnded) outgoing.destroy()
        await closed
      }
    },
    async teardown() {
      const closed = waitForClose(server)
      server.close()
      server.closeAllConnections()
      await closed
    },
  }
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, [encoding, encode]] of Object.entries(encodings)) {
  scenarios[name + '-cancel-clone'] = exchange(encoding, encode, true, async (response) => {
    const clone = response.clone()
    const [data] = await Promise.all([response.arrayBuffer(), clone.body!.cancel()])
    assert.equal(data.byteLength, raw.length)
  })
  scenarios[name + '-abort-read'] = exchange(encoding, encode, false, async (response, _outgoing, controller) => {
    const read = response.arrayBuffer()
    controller.abort()
    await assert.rejects(read, { name: 'AbortError' })
  })
  scenarios[name + '-short-body'] = exchange(encoding, encode, false, async (response, outgoing) => {
    const read = response.arrayBuffer()
    outgoing.destroy()
    await assert.rejects(read, TypeError)
  })
  scenarios[name + '-reject-write'] = exchange(encoding, encode, true, async (response) => {
    const sink = new WritableStream({
      write() {
        throw new Error('stop decoding')
      },
    })
    await assert.rejects(response.body!.pipeTo(sink, { signal: longLivedSignal }), /stop decoding/)
    assert(!response.body!.locked)
  })
}
