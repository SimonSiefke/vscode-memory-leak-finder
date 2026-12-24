import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer((request, response) => {
  request.resume()
  request.on('end', () => response.end('ok'))
})
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const request = http.request({ port, host: '127.0.0.1', method: 'POST', agent: false, headers: { expect: '100-continue' } })
  request.flushHeaders()
  await once(request, 'continue')
  request.end('hello')
  const [response] = await once(request, 'response')
  response.resume()
  await once(response, 'close')
}

export const teardown = () => {
  server.close()
}
