import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer()
server.on('upgrade', (request, socket) => {
  socket.on('error', () => {})
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: test\r\nConnection: Upgrade\r\n\r\n')
  socket.on('data', (data: Buffer) => socket.end(data))
})
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const request = http.get({ port, host: '127.0.0.1', headers: { connection: 'Upgrade', upgrade: 'test' } })
  const [, socket] = await once(request, 'upgrade')
  socket.write('hello')
  socket.resume()
  socket.end()
  await once(socket, 'close')
}

export const teardown = () => {
  server.close()
}
