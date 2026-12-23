import { once } from 'node:events'
import net from 'node:net'
import { join } from 'node:path'

export const runtimes = ['node', 'bun']

const path = process.platform === 'win32' ? `\\\\.\\pipe\\node-e2e-${process.pid}` : join(process.cwd(), 's')

export const run = async () => {
  const server = net.createServer((socket) => socket.end('ok')).listen(path)
  await once(server, 'listening')
  const socket = net.connect(path)
  socket.resume()
  await once(socket, 'close')
  server.close()
  await once(server, 'close')
}
