import dgram from 'node:dgram'
import dns from 'node:dns'
import { callback, expectError, ignoreError, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}

const bind = async (options: dgram.SocketOptions = { type: 'udp4' }) => {
  const socket = dgram.createSocket(options)
  await callback((done) => socket.bind(0, '127.0.0.1', done as () => void))
  return socket
}
const close = async (socket: dgram.Socket) => {
  socket.close()
  await waitForClose(socket)
}
const udp: Record<string, () => Promise<unknown>> = {
  'create-close': async () => close(dgram.createSocket('udp4')),
  'bind-close': async () => close(await bind()),
  signal: async () => close(await bind({ type: 'udp4', signal: longLivedSignal })),
  abort: async () => {
    const controller = new AbortController()
    const socket = await bind({ type: 'udp4', signal: controller.signal })
    controller.abort()
    await waitForClose(socket)
  },
  lookup: async () => {
    const socket = dgram.createSocket({ type: 'udp4', lookup: (host: any, options: any, done: any) => done(null, '127.0.0.1', 4) })
    await callback((done) => socket.send('a', 9, 'example.test', done))
    await close(socket)
  },
  'send-error': async () => {
    const socket = dgram.createSocket('udp4')
    await expectError(() => callback((done) => socket.send(Buffer.alloc(70_000), 9, '127.0.0.1', done)))
    await close(socket)
  },
  connect: async () => {
    const receiver = await bind()
    const sender = dgram.createSocket('udp4')
    await callback((done) => sender.connect(receiver.address().port, '127.0.0.1', done as () => void))
    const message = nextEvent(receiver, 'message')
    sender.send(['a', 'b'])
    await message
    sender.disconnect()
    await Promise.all([close(sender), close(receiver)])
  },
  options: async () => {
    const socket = await bind({ type: 'udp4', reuseAddr: true })
    socket.setBroadcast(true)
    socket.setTTL(10)
    socket.setRecvBufferSize(10_000)
    socket.unref().ref()
    await close(socket)
  },
  multicast: async () => {
    const socket = await bind()
    await ignoreError(() => {
      socket.addMembership('224.0.0.114', '127.0.0.1')
      socket.dropMembership('224.0.0.114', '127.0.0.1')
    })
    await close(socket)
  },
  'bind-error': async () => {
    const first = await bind()
    const second = dgram.createSocket({ type: 'udp4', signal: longLivedSignal })
    const error = nextEvent(second, 'error')
    second.bind(first.address().port, '127.0.0.1')
    await error
    await Promise.all([close(first), close(second)])
  },
}
for (const [name, run] of Object.entries(udp)) scenarios[`dgram-${name}`] = { run }

// Answers every question with NXDOMAIN, except names starting with "hang".
const createDnsServer = async () => {
  const server = await bind()
  server.on('message', (query, remote) => {
    if (query.includes('hang')) return
    const answer = Buffer.from(query)
    answer[2] = 0x81
    answer[3] = 0x83
    server.send(answer, remote.port, remote.address, noop)
  })
  return server
}
const types = ['A', 'AAAA', 'ANY', 'CAA', 'CNAME', 'MX', 'NAPTR', 'NS', 'PTR', 'SOA', 'SRV', 'TLSA', 'TXT']
let server: dgram.Socket
const withResolver = (Resolver: any, options: object, run: (resolver: any) => Promise<unknown>, shared = false): Scenario => {
  let resolver: any
  const create = () => {
    const value = new Resolver({ tries: 1, ...options })
    value.setServers([`127.0.0.1:${server.address().port}`])
    return value
  }
  return {
    async setup() {
      server ??= await createDnsServer()
      if (shared) resolver = create()
    },
    run: () => run(resolver ?? create()),
  }
}
for (const type of types) {
  scenarios[`dns-callback-${type}`] = withResolver(
    dns.Resolver,
    {},
    (resolver) => expectError(() => callback((done) => resolver.resolve('missing.test', type, done))),
    true,
  )
  scenarios[`dns-promises-${type}`] = withResolver(
    dns.promises.Resolver,
    {},
    (resolver) => expectError(() => resolver.resolve('missing.test', type)),
    true,
  )
  scenarios[`dns-cancel-${type}`] = withResolver(dns.promises.Resolver, {}, async (resolver) => {
    const result = expectError(() => resolver.resolve('hang.test', type))
    resolver.cancel()
    await result
  })
  scenarios[`dns-timeout-${type}`] = withResolver(dns.promises.Resolver, { timeout: 5 }, (resolver) =>
    expectError(() => resolver.resolve('hang.test', type)),
  )
}
scenarios['dns-reverse'] = withResolver(dns.promises.Resolver, {}, (resolver) => ignoreError(() => resolver.reverse('127.0.0.1')))
scenarios['dns-lookup-callback'] = { run: () => callback((done) => dns.lookup('localhost', { all: true }, done)) }
scenarios['dns-lookup-promises'] = { run: () => dns.promises.lookup('127.0.0.1') }
scenarios['dns-lookup-service'] = { run: () => ignoreError(() => dns.promises.lookupService('127.0.0.1', 22)) }
