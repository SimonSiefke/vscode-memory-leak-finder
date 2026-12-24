import { once } from 'node:events'
import { waitForClose } from '../src/waitForClose.ts'
import net, { type AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

let port = 0

export const setup = async () => {
  const server = net.createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
  server.close()
  await once(server, 'close')
}

export const run = async () => {
  const socket = net.connect({ port, host: 'localhost', autoSelectFamily: true })
  socket.setTimeout(300_000)
  socket.on('error', () => {})
  await waitForClose(socket)
}
