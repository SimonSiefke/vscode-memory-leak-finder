import { once } from 'node:events'
import http2 from 'node:http2'
import type { AddressInfo } from 'node:net'
import { cert, key } from '../src/certificate.ts'

export const runtimes = ['node', 'bun']

const server = http2.createSecureServer({ cert, key }, (request, response) => {
  request.resume()
  response.addTrailers({ 'x-trailer': 'value' })
  response.end('ok')
})
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const client = http2.connect(`https://127.0.0.1:${port}`, { ca: cert })
  const request = client.request({ ':path': '/', ':method': 'POST' })
  request.end('hello')
  request.resume()
  await once(request, 'close')
  client.close()
  await once(client, 'close')
}

export const teardown = () => {
  server.close()
}
