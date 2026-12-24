import { cert, key } from '../../src/certificate.ts'
import { noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(100_000)
let onServerClose: () => void = noop
const servers: Record<string, any> = {}

const createServer = (options: any = {}, websocket: any = {}) =>
  Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    ...options,
    fetch(request: Request, server: any) {
      const { pathname } = new URL(request.url)
      if (pathname === '/reject') return new Response('no', { status: 400 })
      if (pathname === '/late') return Bun.sleep(1).then(() => void server.upgrade(request, { data: { pathname } }))
      if (server.upgrade(request, { data: { pathname, request }, headers: { 'x-a': 'b' } })) return
      return new Response('no upgrade', { status: 426 })
    },
    websocket: {
      open(socket: any) {
        const { pathname } = socket.data
        if (pathname === '/subscribe' || pathname === '/unsubscribe') socket.subscribe('topic')
        if (pathname === '/unsubscribe') socket.unsubscribe('topic')
        if (pathname === '/subscribe-many') for (let index = 0; index < 20; index++) socket.subscribe(`topic-${index}`)
        if (pathname === '/subscribe-unique') socket.subscribe(crypto.randomUUID())
        if (pathname === '/server-close') socket.close(1000, 'bye')
        if (pathname === '/server-terminate') socket.terminate()
        if (pathname === '/throws') throw new Error('expected')
      },
      message(socket: any, message: any) {
        if (message === 'publish') {
          socket.publish('topic', 'a')
          socket.publish('topic', large)
        }
        if (message === 'cork') {
          return socket.cork(() => {
            socket.send('a')
            socket.send('b')
          })
        }
        socket.send(message)
      },
      close() {
        onServerClose()
      },
      drain: noop,
      ping: noop,
      pong: noop,
      ...websocket,
    },
  })

export const load = () => {
  servers.plain = createServer()
  servers.compressed = createServer({}, { perMessageDeflate: true })
  servers.tls = createServer({ tls: { cert, key } })
}

const open = (name: string, path = '/', options: any = {}): WebSocket => {
  const url = new URL(path, servers[name].url)
  url.protocol = name === 'tls' ? 'wss:' : 'ws:'
  return new WebSocket(url, { tls: { rejectUnauthorized: false }, ...options } as any)
}
const event = (socket: WebSocket, name: string): Promise<any> =>
  new Promise((resolve) => socket.addEventListener(name, resolve, { once: true }))

const session = async (name: string, path: string, use: (socket: WebSocket) => unknown, options?: any) => {
  const serverClosed = new Promise<void>((resolve) => {
    onServerClose = resolve
  })
  const socket = open(name, path, options)
  socket.addEventListener('error', noop)
  const closed = event(socket, 'close')
  await event(socket, 'open')
  await use(socket)
  await Promise.all([closed, serverClosed])
}
const echo = async (socket: WebSocket, message: any) => {
  const response = event(socket, 'message')
  socket.send(message)
  await response
}

const uses: Record<string, (socket: any) => unknown> = {
  close: (socket) => socket.close(),
  'close-code': (socket) => socket.close(4000, 'reason'),
  terminate: (socket) => socket.terminate(),
  'echo-text': async (socket) => {
    await echo(socket, 'hello')
    socket.close()
  },
  'echo-large': async (socket) => {
    await echo(socket, large)
    socket.close()
  },
  'echo-binary': async (socket) => {
    socket.binaryType = 'arraybuffer'
    await echo(socket, new Uint8Array(1000))
    socket.binaryType = 'nodebuffer'
    await echo(socket, new Uint8Array(1000))
    socket.close()
  },
  'echo-blob': async (socket) => {
    socket.binaryType = 'blob'
    await echo(socket, new Uint8Array(1000))
    socket.close()
  },
  'ping-pong': async (socket) => {
    const pong = event(socket, 'pong')
    socket.ping('a')
    await pong
    socket.pong('b')
    socket.close()
  },
  cork: async (socket) => {
    const response = event(socket, 'message')
    socket.send('cork')
    await response
    socket.close()
  },
  'on-handlers': async (socket) => {
    socket.onmessage = () => socket.readyState
    socket.onerror = () => socket.readyState
    socket.onclose = () => socket.readyState
    await echo(socket, 'a')
    socket.close()
  },
  'close-with-unsent-messages': (socket) => {
    for (let index = 0; index < 20; index++) socket.send(large)
    socket.terminate()
  },
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
for (const name of ['plain', 'compressed', 'tls']) {
  for (const [use, run] of Object.entries(uses)) add(`${name}-${use}`, () => session(name, '/', run))
  for (const path of ['/subscribe', '/unsubscribe', '/subscribe-many', '/subscribe-unique']) {
    add(`${name}${path.replace('/', '-')}`, () =>
      session(name, path, async (socket) => {
        servers[name].publish('topic', 'a')
        await echo(socket, 'publish')
        socket.close()
      }),
    )
  }
  for (const path of ['/server-close', '/server-terminate']) add(`${name}${path.replace('/', '-')}`, () => session(name, path, noop))
  add(`${name}-rejected`, async () => {
    const socket = open(name, '/reject')
    socket.addEventListener('error', noop)
    await event(socket, 'close')
  })
  add(`${name}-late-upgrade`, () => session(name, '/late', (socket) => socket.close()))
  add(`${name}-close-while-connecting`, async () => {
    const socket = open(name)
    socket.addEventListener('error', noop)
    const closed = event(socket, 'close')
    socket.close()
    await closed
  })
  add(`${name}-terminate-while-connecting`, async () => {
    const socket: any = open(name)
    socket.addEventListener('error', noop)
    const closed = event(socket, 'close')
    socket.terminate()
    await closed
  })
}
add('client-headers-and-protocols', () => session('plain', '/', (socket) => socket.close(), { headers: { 'x-a': 'b' } }))
add('client-refused', async () => {
  const socket = new WebSocket('ws://127.0.0.1:1')
  socket.addEventListener('error', noop)
  await event(socket, 'close')
})
add('client-tls-rejected', async () => {
  const url = new URL(servers.tls.url)
  url.protocol = 'wss:'
  const socket = new WebSocket(url)
  socket.addEventListener('error', noop)
  await event(socket, 'close')
})
add('client-invalid-url', () => {
  try {
    new WebSocket('invalid')
  } catch {}
})
add('server-stop-with-open-socket', async () => {
  const server = createServer()
  const url = new URL(server.url)
  url.protocol = 'ws:'
  const socket = new WebSocket(url)
  socket.addEventListener('error', noop)
  const closed = event(socket, 'close')
  await event(socket, 'open')
  await server.stop(true)
  await closed
})
add('server-idle-options', async () => {
  const server = createServer({}, { idleTimeout: 10, maxPayloadLength: 100, sendPings: false })
  const url = new URL(server.url)
  url.protocol = 'ws:'
  const socket = new WebSocket(url)
  socket.addEventListener('error', noop)
  const closed = event(socket, 'close')
  await event(socket, 'open')
  socket.send(large)
  await closed
  await server.stop(true)
})
