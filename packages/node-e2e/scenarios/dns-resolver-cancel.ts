import dgram from 'node:dgram'
import dns from 'node:dns/promises'
import { once } from 'node:events'

export const runtimes = ['node', 'bun']

// A local DNS server that never answers.
const server = dgram.createSocket('udp4')

export const setup = async () => {
  server.bind(0, '127.0.0.1')
  await once(server, 'listening')
}

export const run = async () => {
  await dns.lookup('localhost')
  const resolver = new dns.Resolver({ timeout: 300_000 })
  resolver.setServers([`127.0.0.1:${server.address().port}`])
  const result = resolver.resolve4('example.test').catch(() => {})
  resolver.cancel()
  await result
}

export const teardown = () => {
  server.close()
}
