import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { waitForClose } from '../src/waitForClose.ts'
import tls from 'node:tls'
import { cert, key } from '../src/certificate.ts'

export const runtimes = ['node', 'bun']

const server = tls.createServer({ cert, key })
server.on('tlsClientError', () => {})

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}

// The client doesn't trust the certificate, so the handshake fails.
export const run = async () => {
  const socket = tls.connect({ port: (server.address() as AddressInfo).port, host: '127.0.0.1' })
  socket.on('error', () => {})
  await waitForClose(socket)
}

export const teardown = () => {
  server.close()
}
