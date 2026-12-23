import { once } from 'node:events'
import https from 'node:https'
import type { AddressInfo } from 'node:net'
import { cert, key } from '../src/certificate.ts'

export const runtimes = ['node', 'bun']

const server = https.createServer({ cert, key }, (request, response) => response.end('ok'))
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const agent = new https.Agent({ keepAlive: true, ca: cert })
  const request = https.get({ port, host: '127.0.0.1', agent })
  const [response] = await once(request, 'response')
  response.resume()
  await once(response, 'close')
  agent.destroy()
}

export const teardown = () => {
  server.close()
}
