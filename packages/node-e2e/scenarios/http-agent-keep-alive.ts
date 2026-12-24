import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer((request, response) => response.end('ok'))
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const agent = new http.Agent({ keepAlive: true, timeout: 300_000 })
  for (let i = 0; i < 3; i++) {
    const request = http.get({ port, host: '127.0.0.1', agent })
    const [response] = await once(request, 'response')
    response.resume()
    await once(response, 'close')
  }
  agent.destroy()
}

export const teardown = () => {
  server.close()
}
