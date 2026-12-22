import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { cert, key } from '../../src/certificate.ts'
import { callback, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { ws: '8.23.4' }
let WebSocket: any
let WebSocketServer: any
let createWebSocketStream: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ WebSocket, WebSocketServer, createWebSocketStream } = await importPackage('ws'))
}

export const scenarios: Record<string, Scenario> = {}

const large = 'large message '.repeat(40_000)

// The first message tells the server how the connection ends.
const commands: Record<string, (socket: any) => void> = {
  close: (socket) => socket.close(1000, 'bye'),
  terminate: (socket) => socket.terminate(),
  'send-terminate': (socket) => {
    for (let i = 0; i < 20; i++) socket.send(large)
    socket.terminate()
  },
  'raw-end': (socket) => socket._socket.end(),
  'raw-reset': (socket) => socket._socket.resetAndDestroy?.() ?? socket._socket.destroy(),
  'unfinished-fragment': (socket) => {
    socket.send(large, { fin: false })
    socket.terminate()
  },
  ping: (socket) => {
    socket.once('pong', () => socket.close())
    socket.ping('ping')
  },
  stream: (socket) => {
    for (let i = 0; i < 20; i++) socket.send(large)
  },
}

const onConnection = (socket: any) => {
  socket.on('error', noop)
  socket.once('message', (data: Buffer) => {
    const command = String(data.subarray(0, 40))
    if (commands[command]) commands[command](socket)
    else socket.send(data)
  })
}

const serverEnds =
  (command: string) =>
  async (client: any): Promise<void> => {
    client.send(command)
    await waitForClose(client)
  }

const endings: Record<string, (client: any) => Promise<void>> = {
  'client-close': async (client) => {
    client.close()
    await waitForClose(client)
  },
  'client-close-reason': async (client) => {
    client.close(4000, 'reason')
    await waitForClose(client)
  },
  'client-terminate': async (client) => {
    client.terminate()
    await waitForClose(client)
  },
  'client-terminate-pending-send': async (client) => {
    for (let i = 0; i < 20; i++) client.send(large, noop)
    client.terminate()
    await waitForClose(client)
  },
  'client-close-pending-send': async (client) => {
    for (let i = 0; i < 5; i++) client.send(large)
    client.close()
    await waitForClose(client)
  },
  'client-unfinished-fragments': async (client) => {
    client.send(large, { fin: false })
    await callback((done) => client.send(large, { fin: false }, done))
    client.terminate()
    await waitForClose(client)
  },
  'fragments-echo': async (client) => {
    client.send(large, { fin: false })
    client.send(large, { fin: true })
    await nextEvent(client, 'message')
    client.close()
    await waitForClose(client)
  },
  'binary-echo': async (client) => {
    client.binaryType = 'arraybuffer'
    client.send(new Uint8Array(100_000))
    await nextEvent(client, 'message')
    client.close()
    await waitForClose(client)
  },
  'blob-echo': async (client) => {
    client.binaryType = 'blob'
    client.send(new Blob([large]))
    await nextEvent(client, 'message')
    client.close()
    await waitForClose(client)
  },
  'send-after-close': async (client) => {
    client.close()
    await waitForClose(client)
    client.send('late', noop)
    client.ping('late', undefined, noop)
  },
  'paused-terminate': async (client) => {
    client.pause()
    client.send('stream')
    client.terminate()
    await waitForClose(client)
  },
  'event-listeners-close': async (client) => {
    client.addEventListener('message', noop)
    client.onmessage = noop
    client.onclose = noop
    client.removeEventListener('message', noop)
    client.close()
    await waitForClose(client)
  },
  'client-ping': async (client) => {
    client.ping()
    await nextEvent(client, 'pong')
    client.close()
    await waitForClose(client)
  },
  'server-ping': serverEnds('ping'),
  'server-close': serverEnds('close'),
  'server-terminate': serverEnds('terminate'),
  'server-send-terminate': serverEnds('send-terminate'),
  'server-raw-end': serverEnds('raw-end'),
  'server-raw-reset': serverEnds('raw-reset'),
  'server-unfinished-fragment': serverEnds('unfinished-fragment'),
}

const variants: Record<string, { tls?: boolean; server?: object; client?: () => object }> = {
  plain: {},
  deflate: { server: { perMessageDeflate: true } },
  'deflate-no-takeover': {
    server: { perMessageDeflate: { serverNoContextTakeover: true, clientNoContextTakeover: true, concurrencyLimit: 2 } },
  },
  agent: { client: () => ({ agent: keepAliveAgent }) },
  tls: { tls: true, client: () => ({ agent: tlsAgent }) },
}
const keepAliveAgent = new http.Agent({ keepAlive: true })
const tlsAgent = new https.Agent({ keepAlive: true, ca: cert })

for (const [variant, options] of Object.entries(variants)) {
  for (const [ending, run] of Object.entries(endings)) {
    // Other variants only repeat the endings that involve their own code.
    if (['agent', 'tls'].includes(variant) && !/^(client-close|client-terminate.*|server-terminate|server-close)$/.test(ending)) continue
    if (variant === 'deflate-no-takeover' && !/fragment|terminate|echo/.test(ending)) continue
    let webServer: http.Server | https.Server
    let server: any
    let url: string
    scenarios[`${variant}-${ending}`] = {
      async setup() {
        webServer = options.tls ? https.createServer({ cert, key }) : http.createServer()
        server = new WebSocketServer({ server: webServer, ...options.server })
        server.on('connection', onConnection)
        url = `${options.tls ? 'wss' : 'ws'}://127.0.0.1:${await listen(webServer)}`
      },
      async run() {
        const client = new WebSocket(url, options.client?.() ?? {})
        client.on('error', noop)
        await nextEvent(client, 'open')
        await run(client)
      },
      teardown() {
        server.close()
        webServer.close()
      },
    }
  }
}

const fails = async (client: any) => {
  let failed = false
  client.on('error', () => (failed = true))
  await waitForClose(client)
  if (!failed) throw new Error('Expected the connection to fail')
}

let noServer: any
let sharedUrl: string
const shared = async () => {
  if (noServer) return
  noServer = new WebSocketServer({ noServer: true, handleProtocols: (protocols: Set<string>) => !protocols.has('bad') && 'good' })
  noServer.on('connection', onConnection)
  const webServer = http.createServer((request, response) => {
    if (request.url === '/redirect') {
      response.writeHead(302, { location: '/ok' })
      response.end()
      return
    }
    if (request.url === '/loop') {
      response.writeHead(302, { location: '/loop' })
      response.end()
      return
    }
    response.writeHead(401)
    response.end('no')
  })
  webServer.on('upgrade', (request, socket, head) => {
    socket.on('error', noop)
    switch (request.url) {
      case '/hang':
        // Upgraded sockets are half-open, so the server has to end its side too.
        socket.on('end', () => socket.end())
        socket.resume()
        break
      case '/destroy':
        socket.destroy()
        break
      case '/bad-accept':
        socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: x\r\n\r\n')
        break
      case '/reject':
        socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        break
      case '/invalid-frame':
        noServer.handleUpgrade(request, socket, head, (client: any) => {
          client.on('error', noop)
          socket.write(Buffer.from([0xff, 0xff, 1, 2, 3, 4]))
        })
        break
      case '/redirect':
        socket.end('HTTP/1.1 302 Found\r\nLocation: /ok\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        break
      case '/loop':
        socket.end('HTTP/1.1 302 Found\r\nLocation: /loop\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        break
      default:
        noServer.handleUpgrade(request, socket, head, (client: any) => noServer.emit('connection', client, request))
    }
  })
  sharedUrl = `ws://127.0.0.1:${await listen(webServer)}`
}

const handshakes: Record<string, () => Promise<unknown>> = {
  'handshake-close-while-connecting': async () => {
    const client = new WebSocket(`${sharedUrl}/ok`)
    client.close()
    await fails(client)
  },
  'handshake-terminate-while-hanging': async () => {
    const client = new WebSocket(`${sharedUrl}/hang`)
    const request = client._req
    await nextEvent(request, 'socket')
    client.terminate()
    await fails(client)
  },
  'handshake-timeout': () => fails(new WebSocket(`${sharedUrl}/hang`, { handshakeTimeout: 20 })),
  'handshake-timeout-agent': () => fails(new WebSocket(`${sharedUrl}/hang`, { handshakeTimeout: 20, agent: keepAliveAgent })),
  'handshake-server-destroys': () => fails(new WebSocket(`${sharedUrl}/destroy`)),
  'handshake-rejected': () => fails(new WebSocket(`${sharedUrl}/reject`)),
  'handshake-rejected-agent': () => fails(new WebSocket(`${sharedUrl}/reject`, { agent: keepAliveAgent })),
  'handshake-invalid-accept': () => fails(new WebSocket(`${sharedUrl}/bad-accept`)),
  'handshake-invalid-protocol': () => fails(new WebSocket(`${sharedUrl}/ok`, 'bad')),
  'handshake-refused': () => fails(new WebSocket('ws://127.0.0.1:1')),
  'handshake-redirect-loop': () => fails(new WebSocket(`${sharedUrl}/loop`, { followRedirects: true, maxRedirects: 3 })),
  'handshake-unexpected-response': async () => {
    const client = new WebSocket(`${sharedUrl}/reject`)
    client.on('error', noop)
    await new Promise<void>((resolve) => {
      client.once('unexpected-response', (request: http.ClientRequest, response: http.IncomingMessage) => {
        response.resume()
        response.once('close', () => {
          request.destroy()
          resolve()
        })
      })
    })
  },
  'invalid-frame': () => fails(new WebSocket(`${sharedUrl}/invalid-frame`)),
  'max-payload-exceeded': async () => {
    const client = new WebSocket(`${sharedUrl}/ok`, { maxPayload: 1000 })
    client.once('open', () => client.send(large))
    await fails(client)
  },
  'client-signal': async () => {
    const client = new WebSocket(`${sharedUrl}/ok`, { signal: longLivedSignal })
    client.once('open', () => client.close())
    await waitForClose(client)
  },
  'protocol-close': async () => {
    const client = new WebSocket(`${sharedUrl}/ok`, 'good')
    client.once('open', () => client.close())
    await waitForClose(client)
  },
  'redirect-close': async () => {
    const client = new WebSocket(`${sharedUrl}/redirect`, { followRedirects: true })
    client.once('open', () => client.close())
    await waitForClose(client)
  },
  'client-destroys-raw-handshake': async () => {
    const { port } = new URL(sharedUrl)
    const socket = net.connect(Number(port), '127.0.0.1')
    socket.write(
      'GET / HTTP/1.1\r\nHost: a\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
    )
    await nextEvent(socket, 'data')
    socket.destroy()
    await waitForClose(socket)
  },
  'server-rejects-raw-handshake': async () => {
    const { port } = new URL(sharedUrl)
    const socket = net.connect(Number(port), '127.0.0.1')
    socket.write('GET / HTTP/1.1\r\nHost: a\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 1\r\n\r\n')
    await waitForClose(socket.resume())
  },
}

const streams: Record<string, () => Promise<unknown>> = {
  'stream-echo-end': async () => {
    const stream = createWebSocketStream(new WebSocket(sharedUrl), { encoding: 'utf8' })
    stream.write('hello')
    await nextEvent(stream, 'data')
    stream.end()
    await waitForClose(stream.resume())
  },
  'stream-destroy-while-connecting': async () => {
    const stream = createWebSocketStream(new WebSocket(sharedUrl))
    stream.on('error', noop)
    stream.write('hello')
    stream.destroy()
    await waitForClose(stream)
  },
  'stream-destroy-unread': async () => {
    const client = new WebSocket(sharedUrl)
    const stream = createWebSocketStream(client)
    stream.on('error', noop)
    stream.write('stream')
    await nextEvent(stream, 'readable')
    stream.destroy()
    await waitForClose(stream)
  },
  'stream-destroy-error': async () => {
    const stream = createWebSocketStream(new WebSocket(sharedUrl))
    stream.on('error', noop)
    stream.write('hello')
    await nextEvent(stream, 'data')
    stream.destroy(new Error('stop'))
    await waitForClose(stream)
  },
  'stream-server-terminates': async () => {
    const stream = createWebSocketStream(new WebSocket(sharedUrl))
    stream.on('error', noop)
    stream.write('terminate')
    await nextEvent(stream.resume(), 'end')
    stream.end()
    await waitForClose(stream)
  },
  'stream-iterate-break': async () => {
    const stream = createWebSocketStream(new WebSocket(sharedUrl))
    const closed = waitForClose(stream)
    stream.write('stream')
    for await (const _ of stream) break
    await closed
  },
}

for (const [name, run] of Object.entries({ ...handshakes, ...streams })) scenarios[name] = { setup: shared, run }

let upgradeServer: http.Server
const useUpgradeServer = async () => {
  upgradeServer ??= http.createServer()
  if (!upgradeServer.listening) await listen(upgradeServer)
}

Object.assign(scenarios, {
  'server-create-close': {
    async run() {
      const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
      await nextEvent(server, 'listening')
      server.close()
      await waitForClose(server)
    },
  },
  'server-close-open-clients': {
    async run() {
      const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
      await nextEvent(server, 'listening')
      const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
      await nextEvent(client, 'open')
      server.close()
      for (const socket of server.clients) socket.terminate()
      await Promise.all([waitForClose(server), waitForClose(client)])
    },
  },
  'server-attach-detach-http-server': {
    setup: useUpgradeServer,
    async run() {
      const server = new WebSocketServer({ server: upgradeServer })
      const client = new WebSocket(`ws://127.0.0.1:${(upgradeServer.address() as net.AddressInfo).port}`)
      await nextEvent(client, 'open')
      client.close()
      await waitForClose(client)
      server.close()
      await waitForClose(server)
    },
  },
  'verify-client-async-disconnect': {
    async run() {
      let verify: (() => void) | undefined
      const verifying = Promise.withResolvers<void>()
      const server = new WebSocketServer({
        port: 0,
        host: '127.0.0.1',
        verifyClient: (_info: unknown, done: (ok: boolean) => void) => {
          verify = () => done(true)
          verifying.resolve()
        },
      })
      await nextEvent(server, 'listening')
      const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
      client.on('error', noop)
      await verifying.promise
      client.terminate()
      await waitForClose(client)
      verify!()
      server.close()
      await waitForClose(server)
    },
  },
  'broadcast-heartbeat': {
    async run() {
      const server = new WebSocketServer({ port: 0, host: '127.0.0.1', perMessageDeflate: true })
      await nextEvent(server, 'listening')
      const url = `ws://127.0.0.1:${server.address().port}`
      const clients = [new WebSocket(url), new WebSocket(url), new WebSocket(url)]
      await Promise.all(clients.map((client) => nextEvent(client, 'open')))
      const received = clients.map((client) => nextEvent(client, 'message'))
      for (const socket of server.clients) {
        socket.ping()
        socket.send(large)
      }
      await Promise.all(received)
      for (const client of clients) client.close()
      await Promise.all(clients.map(waitForClose))
      server.close()
      await waitForClose(server)
    },
  },
} satisfies Record<string, Scenario>)
