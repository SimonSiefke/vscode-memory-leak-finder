import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import tls from 'node:tls'
import { cert, key } from '../src/certificate.ts'

export const runtimes = ['node', 'bun']

const server = tls.createServer({ cert, key }, (socket) => {
  socket.on('error', () => {})
  socket.setTimeout(300_000)
  socket.pipe(socket)
})

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}

export const run = async () => {
  const socket = tls.connect({ port: (server.address() as AddressInfo).port, host: '127.0.0.1', ca: cert })
  socket.setTimeout(300_000)
  await once(socket, 'secureConnect')
  socket.write('hello')
  await once(socket, 'data')
  socket.destroy()
  await once(socket, 'close')
}

export const teardown = () => {
  server.close()
}
