import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer((request, response) => {
  response.setTimeout(300_000)
  request.setTimeout(300_000)
  response.write('partial')
})
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const request = http.get({ port, host: '127.0.0.1', agent: false })
  const [response] = await once(request, 'response')
  response.on('error', () => {})
  const [, socket] = [request.destroy(), request.socket!]
  if (!socket.closed) await once(socket, 'close')
}

export const teardown = () => {
  server.closeAllConnections()
  server.close()
}
