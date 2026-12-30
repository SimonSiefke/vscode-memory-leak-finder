import assert from 'node:assert/strict'
import { once } from 'node:events'
import http2 from 'node:http2'
import { listen, longLivedSignal, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

const phases = {
  async headers(server: http2.ServerHttp2Stream, client: http2.ClientHttp2Stream) {
    const response = once(client, 'response')
    server.respond()
    await response
  },
  async body(server: http2.ServerHttp2Stream, client: http2.ClientHttp2Stream) {
    const received = once(client, 'data')
    server.write('partial')
    await received
  },
  async upload(server: http2.ServerHttp2Stream, client: http2.ClientHttp2Stream) {
    const received = once(server, 'data')
    client.write('partial')
    await received
  },
  async trailers(server: http2.ServerHttp2Stream) {
    const ready = once(server, 'wantTrailers')
    server.respond({ ':status': 200 }, { waitForTrailers: true })
    server.end('awaiting trailers')
    await ready
  },
  async backpressure(server: http2.ServerHttp2Stream, client: http2.ClientHttp2Stream) {
    client.pause()
    const response = once(client, 'response')
    assert(!server.write(Buffer.alloc(256 * 1024)))
    await response
  },
}

export const scenarios: Record<string, Scenario> = {}
for (const [phase, prepare] of Object.entries(phases)) {
  for (const stop of ['reset', 'remote-reset', 'signal', 'destroy']) {
    let server: http2.Http2Server
    let session: http2.ClientHttp2Session
    scenarios[phase + '-' + stop] = {
      async setup() {
        server = http2.createServer()
        session = http2.connect('http://127.0.0.1:' + (await listen(server)))
        await once(session, 'connect')
      },
      async run() {
        const incoming = once(server, 'stream')
        const sibling = session.request({ ':path': '/sibling' })
        const siblingClosed = waitForClose(sibling)
        const chunks = sibling.toArray()
        const [other] = await incoming
        other.write('before')
        const target = once(server, 'stream')
        const controller = new AbortController()
        const client = session.request(
          { ':method': phase === 'upload' ? 'POST' : 'GET' },
          {
            endStream: phase !== 'upload',
            signal: stop === 'signal' ? controller.signal : longLivedSignal,
          },
        )
        client.on('error', noop)
        const [remote] = await target
        remote.on('error', noop)
        const closed = Promise.all([waitForClose(client), waitForClose(remote)])
        await prepare(remote, client)
        switch (stop) {
          case 'reset':
            client.close(http2.constants.NGHTTP2_CANCEL)
            break
          case 'remote-reset':
            remote.close(http2.constants.NGHTTP2_CANCEL)
            break
          case 'signal':
            controller.abort()
            break
          case 'destroy':
            client.destroy(new Error('interrupted'))
            break
        }
        client.resume()
        await closed
        other.end('after')
        assert.equal(Buffer.concat(await chunks).toString(), 'beforeafter')
        await siblingClosed
      },
      async teardown() {
        const closed = Promise.all([waitForClose(session), waitForClose(server)])
        session.destroy()
        server.close()
        await closed
      },
    }
  }
}
