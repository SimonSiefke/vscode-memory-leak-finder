import net from 'node:net'
import tls from 'node:tls'
import { cert, key } from '../src/certificate.ts'
import { callback, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

const endings: Record<string, (socket: net.Socket) => Promise<void>> = {
  'client-end': async (socket) => {
    socket.end('end')
    await waitForClose(socket.resume())
  },
  'client-destroy': async (socket) => {
    socket.destroy()
    await waitForClose(socket)
  },
  'client-destroy-error': async (socket) => {
    socket.destroy(new Error('stop'))
    await waitForClose(socket)
  },
  'client-destroy-pending-write': async (socket) => {
    socket.write('x'.repeat(5_000_000))
    socket.destroy()
    await waitForClose(socket)
  },
  'client-destroy-soon': async (socket) => {
    socket.write('a')
    socket.destroySoon()
    await waitForClose(socket)
  },
  'client-reset': async (socket) => {
    socket.resetAndDestroy()
    await waitForClose(socket)
  },
  'server-end': async (socket) => {
    socket.write('server-end')
    await waitForClose(socket.resume())
  },
  'server-destroy': async (socket) => {
    socket.write('server-destroy')
    await waitForClose(socket.resume())
  },
  'server-reset': async (socket) => {
    socket.write('server-reset')
    await waitForClose(socket.resume())
  },
}

const options: Record<string, { connect?: object; apply?: (socket: net.Socket) => void }> = {
  plain: {},
  timeout: { apply: (socket) => socket.setTimeout(300_000) },
  signal: { connect: { signal: longLivedSignal } },
  'keep-alive': { connect: { keepAlive: true, noDelay: true } },
  'half-open': { connect: { allowHalfOpen: true }, apply: (socket) => socket.on('end', () => socket.end()) },
  paused: { apply: (socket) => socket.pause() },
}

const onConnection = (socket: net.Socket) => {
  socket.on('error', noop)
  socket.setTimeout(300_000)
  socket.on('data', (data) => {
    const text = data.toString('latin1', 0, 20)
    if (text === 'server-end') socket.end('bye')
    if (text === 'server-destroy') socket.destroy()
    if (text === 'server-reset') socket.resetAndDestroy()
  })
}

type Connect = (extra: object) => net.Socket

const transports: Record<string, () => { server: net.Server; start: () => Promise<Connect>; ready: string }> = {
  tcp: () => {
    const server = net.createServer(onConnection)
    return {
      server,
      ready: 'connect',
      start: async () => {
        const port = await listen(server)
        return (extra) => net.connect({ host: '127.0.0.1', port, ...extra })
      },
    }
  },
  ipc: () => {
    const server = net.createServer(onConnection)
    const path = process.platform === 'win32' ? `\\\\.\\pipe\\node-e2e-${process.pid}-${pipes++}` : `./s${pipes++}`
    return {
      server,
      ready: 'connect',
      start: async () => {
        await callback((done) => server.listen(path, done as () => void))
        return (extra) => net.connect({ path, ...extra })
      },
    }
  },
  'tls1.2': () => tlsTransport('TLSv1.2'),
  'tls1.3': () => tlsTransport('TLSv1.3'),
}
let pipes = 0

const tlsTransport = (version: tls.SecureVersion) => {
  const server = tls.createServer({ cert, key, minVersion: version, maxVersion: version }, onConnection)
  server.on('tlsClientError', noop)
  return {
    server,
    ready: 'secureConnect',
    start: async () => {
      const port = await listen(server)
      return (extra: object) => tls.connect({ host: '127.0.0.1', port, ca: cert, ...extra })
    },
  }
}

export const scenarios: Record<string, Scenario> = {}

for (const [transport, create] of Object.entries(transports)) {
  for (const [option, { apply, connect }] of Object.entries(options)) {
    for (const [ending, run] of Object.entries(endings)) {
      // Only TCP sockets can be reset.
      if (ending.endsWith('reset') && transport !== 'tcp') continue
      let current: ReturnType<typeof create>
      let open: Connect
      scenarios[`${transport}-${option}-${ending}`] = {
        async setup() {
          current = create()
          open = await current.start()
        },
        async run() {
          const socket = open(connect ?? {})
          socket.on('error', noop)
          apply?.(socket)
          await nextEvent(socket, current.ready)
          await run(socket)
        },
        teardown() {
          current.server.close()
        },
      }
    }
  }
  let early: ReturnType<typeof create>
  let openEarly: Connect
  scenarios[`${transport}-destroy-before-connect`] = {
    async setup() {
      early = create()
      openEarly = await early.start()
    },
    async run() {
      const socket = openEarly({ signal: longLivedSignal })
      socket.on('error', noop)
      socket.setTimeout(300_000)
      socket.destroy()
      await waitForClose(socket)
    },
    teardown() {
      early.server.close()
    },
  }
}

scenarios['server-listen-signal'] = {
  async run() {
    const server = net.createServer()
    await callback((done) => server.listen({ port: 0, host: '127.0.0.1', signal: longLivedSignal }, done as () => void))
    server.close()
    await waitForClose(server)
  },
}
scenarios['server-listen-error'] = {
  async run() {
    const server = net.createServer()
    const port = await listen(server)
    const second = net.createServer()
    const error = nextEvent(second, 'error')
    second.listen({ port, host: '127.0.0.1', signal: longLivedSignal })
    await error
    server.close()
    await waitForClose(server)
  },
}
scenarios['server-max-connections-drop'] = {
  async run() {
    const server = net.createServer(onConnection)
    server.maxConnections = 0
    const port = await listen(server)
    const socket = net.connect(port, '127.0.0.1').on('error', noop)
    await waitForClose(socket.resume())
    server.close()
    await waitForClose(server)
  },
}
scenarios['connect-lookup-error'] = {
  async run() {
    const socket = net.connect({
      host: 'example.test',
      port: 1,
      signal: longLivedSignal,
      lookup: (host: string, options: object, done: any) => done(new Error('stop'), '', 4),
    } as any)
    socket.setTimeout(300_000)
    socket.on('error', noop)
    await waitForClose(socket)
  },
}
scenarios['block-list'] = {
  run() {
    const list = new net.BlockList()
    list.addSubnet('10.0.0.0', 8)
    list.addRange('192.168.0.1', '192.168.0.9')
    list.check('10.1.1.1')
    new net.SocketAddress({ address: '127.0.0.1' })
  },
}

const tlsScenario = (serverOptions: tls.TlsOptions, run: (port: number, server: tls.Server) => Promise<unknown>): Scenario => {
  let server: tls.Server
  let port = 0
  return {
    async setup() {
      server = tls.createServer({ cert, key, ...serverOptions }, onConnection)
      server.on('tlsClientError', noop)
      port = await listen(server)
    },
    run: () => run(port, server),
    teardown() {
      server.close()
    },
  }
}
const secureEnd = async (socket: tls.TLSSocket) => {
  socket.on('error', noop)
  await nextEvent(socket, 'secureConnect')
  socket.end()
  await waitForClose(socket.resume())
}
scenarios['tls-session-resumption'] = tlsScenario({ maxVersion: 'TLSv1.2' }, async (port) => {
  const first = tls.connect({ port, host: '127.0.0.1', ca: cert })
  const session = nextEvent(first, 'session')
  await nextEvent(first, 'secureConnect')
  const data = await session
  first.end()
  await waitForClose(first.resume())
  await secureEnd(tls.connect({ port, host: '127.0.0.1', ca: cert, session: data }))
})
scenarios['tls-alpn-sni'] = tlsScenario(
  { ALPNProtocols: ['a', 'b'], SNICallback: (name, done) => done(null, tls.createSecureContext({ cert, key })) },
  (port) => secureEnd(tls.connect({ port, host: '127.0.0.1', ca: cert, servername: 'localhost', ALPNProtocols: ['b'] })),
)
scenarios['tls-client-certificate'] = tlsScenario({ requestCert: true, ca: cert }, (port) =>
  secureEnd(tls.connect({ port, host: '127.0.0.1', ca: cert, cert, key })),
)
scenarios['tls-untrusted-certificate'] = tlsScenario({}, async (port) => {
  const socket = tls.connect({ port, host: '127.0.0.1', signal: longLivedSignal } as tls.ConnectionOptions).on('error', noop)
  await waitForClose(socket)
})
scenarios['tls-alpn-mismatch'] = tlsScenario({ ALPNProtocols: ['a'] }, async (port) => {
  const socket = tls.connect({ port, host: '127.0.0.1', ca: cert, ALPNProtocols: ['z'] }).on('error', noop)
  await waitForClose(socket)
})
scenarios['tls-renegotiate'] = tlsScenario({ maxVersion: 'TLSv1.2' }, async (port) => {
  const socket = tls.connect({ port, host: '127.0.0.1', ca: cert }).on('error', noop)
  await nextEvent(socket, 'secureConnect')
  await new Promise((resolve) => socket.renegotiate({ rejectUnauthorized: true }, resolve))
  socket.destroy()
  await waitForClose(socket)
})
scenarios['tls-set-secure-context'] = tlsScenario({}, async (port, server) => {
  server.setSecureContext({ cert, key })
  await secureEnd(tls.connect({ port, host: '127.0.0.1', ca: cert }))
})
scenarios['tls-upgrade-plain-socket'] = tlsScenario({}, async (port) => {
  const plain = net.connect(port, '127.0.0.1')
  await secureEnd(tls.connect({ socket: plain, ca: cert }))
})
scenarios['tls-plain-client'] = tlsScenario({}, async (port) => {
  const socket = net.connect(port, '127.0.0.1').on('error', noop)
  socket.write('not tls at all')
  await waitForClose(socket.resume())
})
scenarios['tls-secure-context'] = { run: () => tls.createSecureContext({ cert, key, ca: cert }) }
scenarios['tls-certificate-inspection'] = tlsScenario({}, async (port) => {
  const socket = tls.connect({ port, host: '127.0.0.1', ca: cert })
  await nextEvent(socket, 'secureConnect')
  socket.getPeerCertificate(true)
  socket.getPeerX509Certificate()
  socket.exportKeyingMaterial(16, 'label', Buffer.alloc(0))
  socket.destroy()
  await waitForClose(socket)
})
