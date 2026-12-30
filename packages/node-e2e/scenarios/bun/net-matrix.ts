import { cert, key } from '../../src/certificate.ts'
import { expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = Buffer.alloc(300_000, 'x')
const listeners: Record<string, any> = {}
const tlsClient = { rejectUnauthorized: false }
let onServerClose: () => void = noop

const listen = (options: any = {}, socket: any = {}) =>
  Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    ...options,
    socket: {
      open(peer: any) {
        peer.data = { opened: true }
      },
      data(peer: any, data: Buffer) {
        const text = data.length < 20 ? data.toString() : ''
        if (text === 'end') peer.end('bye')
        else if (text === 'terminate') peer.terminate()
        else if (text === 'large') peer.write(large)
        else peer.write(data)
      },
      drain: noop,
      error: noop,
      close() {
        onServerClose()
      },
      ...socket,
    },
  })

export const load = () => {
  listeners.tcp = listen()
  listeners.tls = listen({ tls: { cert, key } })
}

const session = async (name: string, use: (socket: any, received: Promise<Buffer>) => unknown, extra: any = {}) => {
  const received = Promise.withResolvers<Buffer>()
  const closed = Promise.withResolvers<void>()
  const secure = Promise.withResolvers<void>()
  const serverClosed = new Promise<void>((resolve) => {
    onServerClose = resolve
  })
  const socket = await Bun.connect({
    hostname: '127.0.0.1',
    port: listeners[name].port,
    ...(name === 'tls' && { tls: tlsClient }),
    socket: {
      open: noop,
      ...(name === 'tls' && { handshake: () => secure.resolve() }),
      data(_: any, data: Buffer) {
        received.resolve(data)
      },
      error: noop,
      end: noop,
      close() {
        closed.resolve()
      },
      ...extra,
    },
  })
  // What is written before the handshake is not sent.
  if (name === 'tls') await secure.promise
  await use(socket, received.promise)
  await Promise.all([closed.promise, serverClosed])
}

const uses: Record<string, (socket: any, received: Promise<Buffer>) => unknown> = {
  end: (socket) => socket.end(),
  'end-data': (socket) => socket.end('bye'),
  terminate: (socket) => socket.terminate(),
  echo: async (socket, received) => {
    socket.write('hello')
    await received
    socket.end()
  },
  'large-write': async (socket, received) => {
    socket.write(large)
    socket.flush()
    await received
    socket.terminate()
  },
  'large-read-terminated': async (socket, received) => {
    socket.write('large')
    await received
    socket.terminate()
  },
  'server-end': (socket) => void socket.write('end'),
  'server-terminate': (socket) => void socket.write('terminate'),
  timeout: async (socket, received) => {
    socket.timeout(100)
    socket.write('hello')
    await received
    socket.end()
  },
  'socket-data': async (socket, received) => {
    socket.data = { socket, listener: () => socket }
    socket.write('hello')
    await received
    socket.end()
  },
  'pause-resume': async (socket, received) => {
    socket.pause()
    socket.write('hello')
    socket.resume()
    await received
    socket.end()
  },
  shutdown: async (socket) => {
    socket.shutdown()
    socket.end()
  },
  'ref-unref': (socket) => {
    socket.unref()
    socket.ref()
    socket.end()
  },
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
for (const name of ['tcp', 'tls']) {
  for (const [use, run] of Object.entries(uses)) add(`${name}-${use}`, () => session(name, run))
}
add('tls-session-details', () =>
  session('tls', (socket) => {
    socket.getPeerCertificate?.()
    socket.getCertificate?.()
    socket.getCipher?.()
    socket.getSession?.()
    socket.getTLSVersion?.()
    socket.end()
  }),
)
add('tls-rejected', async () => {
  const closed = Promise.withResolvers<void>()
  await Bun.connect({
    hostname: '127.0.0.1',
    port: listeners.tls.port,
    tls: true,
    socket: { data: noop, error: noop, close: () => closed.resolve(), handshake: (socket: any) => socket.end() },
  }).catch(() => closed.resolve())
  await closed.promise
})
add('tls-to-plain-server', async () => {
  const closed = Promise.withResolvers<void>()
  const socket = await Bun.connect({
    hostname: '127.0.0.1',
    port: listeners.tcp.port,
    tls: tlsClient,
    socket: { data: noop, error: noop, close: () => closed.resolve(), handshake: noop },
  }).catch(noop)
  socket?.terminate()
  if (socket) await closed.promise
})
add('upgrade-tls', async () => {
  const closed = Promise.withResolvers<void>()
  const secure = Promise.withResolvers<void>()
  const socket = await Bun.connect({
    hostname: '127.0.0.1',
    port: listeners.tls.port,
    socket: { data: noop, error: noop, close: noop },
  })
  const [, upgraded] = socket.upgradeTLS({
    tls: tlsClient,
    socket: { data: noop, error: noop, handshake: () => secure.resolve(), close: () => closed.resolve() },
  })
  await secure.promise
  upgraded.end()
  await closed.promise
})
add('refused', () => expectError(() => Bun.connect({ hostname: '127.0.0.1', port: 1, socket: { data: noop } })))
add('refused-with-error-handler', () =>
  Bun.connect({ hostname: '127.0.0.1', port: 1, socket: { data: noop, connectError: noop } }).catch(noop),
)
add('refused-unix', () => expectError(() => Bun.connect({ unix: 'missing.sock', socket: { data: noop } })))
add('unresolvable-host', () => expectError(() => Bun.connect({ hostname: 'invalid.invalid', port: 1, socket: { data: noop } })))
add('invalid-options', async () => {
  await expectError(() => Bun.connect({ hostname: '127.0.0.1', port: 1 }))
  await expectError(() => Bun.connect({ hostname: '127.0.0.1', port: 1, socket: {} }))
  await expectError(() => Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data: 1 } }))
})
add('listener-create-stop', () => listen().stop())
add('listener-tls-create-stop', () => listen({ tls: { cert, key } }).stop(true))
add('listener-invalid-tls', () => expectError(() => listen({ tls: { cert: 'a', key: 'b' } })))
add('listener-port-in-use', () => expectError(() => listen({ port: listeners.tcp.port })))
add('listener-reload', () => {
  const listener = listen()
  listener.reload({ socket: { data: noop, open: noop } })
  listener.data = { listener }
  listener.stop()
})
for (const active of [true, false]) {
  add(`listener-stop-${active ? 'active' : 'graceful'}-with-connection`, async () => {
    const closed = Promise.withResolvers<void>()
    const opened = Promise.withResolvers<void>()
    const listener = listen({}, { open: () => opened.resolve() })
    const socket = await Bun.connect({
      hostname: '127.0.0.1',
      port: listener.port,
      socket: { data: noop, error: noop, close: () => closed.resolve() },
    })
    await opened.promise
    listener.stop(active)
    if (!active) socket.end()
    await closed.promise
  })
}
add('listener-unix', async () => {
  const closed = Promise.withResolvers<void>()
  const listener = Bun.listen({ unix: 'listen.sock', socket: { data: noop, open: noop } })
  const socket = await Bun.connect({ unix: 'listen.sock', socket: { data: noop, close: () => closed.resolve() } })
  socket.end()
  await closed.promise
  listener.stop(true)
})

add('udp-create-close', async () => (await Bun.udpSocket({})).close())
add('udp-send-receive', async () => {
  const received = Promise.withResolvers<void>()
  const server = await Bun.udpSocket({ hostname: '127.0.0.1', socket: { data: () => received.resolve(), error: noop } })
  const client = await Bun.udpSocket({ hostname: '127.0.0.1' })
  client.send('hello', server.port, '127.0.0.1')
  await received.promise
  client.close()
  server.close()
})
add('udp-connected-send-many', async () => {
  const received = Promise.withResolvers<void>()
  const server = await Bun.udpSocket({ hostname: '127.0.0.1', socket: { data: () => received.resolve() } })
  const client = await Bun.udpSocket({ hostname: '127.0.0.1', connect: { hostname: '127.0.0.1', port: server.port } })
  client.sendMany(['a', 'b', new Uint8Array(100)])
  await received.promise
  client.close()
  server.close()
})
add('udp-reload', async () => {
  const socket = await Bun.udpSocket({ socket: { data: noop } })
  socket.reload({ socket: { data: noop, drain: noop } })
  socket.setBroadcast(true)
  socket.close()
})
add('udp-port-in-use', async () => {
  const socket = await Bun.udpSocket({ hostname: '127.0.0.1' })
  await expectError(() => Bun.udpSocket({ hostname: '127.0.0.1', port: socket.port }))
  socket.close()
})
add('udp-invalid', async () => {
  await expectError(() => Bun.udpSocket({ hostname: 'invalid.invalid' }))
  await expectError(() => Bun.udpSocket({ socket: { data: 1 } }))
})
add('dns-lookup', () => Bun.dns.lookup('localhost'))
add('dns-lookup-invalid', () => expectError(() => Bun.dns.lookup('invalid.invalid')))
add('dns-prefetch', () => Bun.dns.prefetch('localhost', 80))
