import { once } from 'node:events'
import net, { type AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = net.createServer((socket) => {
  socket.on('error', () => {})
  socket.setTimeout(300_000)
  socket.pipe(socket)
})
const { signal } = new AbortController()

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}

export const run = async () => {
  const socket = net.connect({ port: (server.address() as AddressInfo).port, host: '127.0.0.1', signal } as net.NetConnectOpts)
  socket.setTimeout(300_000)
  socket.write('hello')
  await once(socket, 'data')
  socket.destroy()
  await once(socket, 'close')
}

export const teardown = () => {
  server.close()
}
