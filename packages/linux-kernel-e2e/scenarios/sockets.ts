import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createConnection, createServer, type Socket } from 'node:net'
import { text } from 'node:stream/consumers'

type Exchange = (client: Socket, peer: Socket) => Promise<void>

const exchange = async (client: Socket, peer: Socket, data: string) => {
  client.end(data)
  assert.equal(await text(peer), data)
}

const exchanges: Record<string, Exchange> = {
  send: (client, peer) => exchange(client, peer, 'hello'),
  receive: (client, peer) => exchange(peer, client, 'reply'),
  'half-close': async (client, peer) => {
    // Reading through an async iterator can also close the writable side on completion.
    let request = ''
    peer.setEncoding('utf8').on('data', (chunk) => {
      request += chunk
    })
    const ended = once(peer, 'end')
    client.end('request')
    await ended
    assert.equal(request, 'request')
    await exchange(peer, client, 'response')
  },
  duplex: async (client, peer) => {
    await Promise.all([exchange(client, peer, 'ping'), exchange(peer, client, 'pong')])
  },
  batch: async (client, peer) => {
    client.cork()
    client.write('a')
    client.write('b')
    client.uncork()
    client.end('c')
    assert.equal(await text(peer), 'abc')
  },
  'large-write': (client, peer) => exchange(client, peer, 'x'.repeat(256 * 1024)),
  'pause-resume': async (client, peer) => {
    peer.pause()
    client.end('delayed')
    await once(peer, 'readable')
    assert.equal(await text(peer), 'delayed')
  },
  'idle-close': async (client, peer) => {
    client.end()
    assert.equal(await text(peer), '')
    peer.end()
    assert.equal(await text(client), '')
  },
}

export const streams = (transport: 'tcp' | 'unix') => {
  const endpoint = transport === 'tcp' ? { host: '127.0.0.1', port: 0 } : { path: 'local.sock' }
  const listen = async () => {
    const server = createServer({ allowHalfOpen: true })
    server.listen(endpoint)
    await once(server, 'listening')
    return server
  }
  const scenarios: Record<string, () => Promise<void>> = {
    'listen-close': async () => {
      await using server = await listen()
      assert.ok(server.listening)
    },
    rebind: async () => {
      const server = await listen()
      const address = server.address()
      await server[Symbol.asyncDispose]()
      assert.ok(address)
      await using second = createServer()
      second.listen(typeof address === 'string' ? { path: address } : { host: address.address, port: address.port })
      await once(second, 'listening')
      assert.deepEqual(second.address(), address)
    },
  }
  for (const [name, run] of Object.entries(exchanges)) {
    scenarios[name] = async () => {
      await using server = await listen()
      const address = server.address()
      assert.ok(address)
      const accepted = once(server, 'connection')
      const target = typeof address === 'string' ? { path: address } : { host: address.address, port: address.port }
      const client = createConnection({ ...target, allowHalfOpen: true })
      const [[peer]] = await Promise.all([accepted, once(client, 'connect')])
      try {
        await run(client, peer)
      } finally {
        client.destroy()
        peer.destroy()
      }
    }
  }
  return scenarios
}
