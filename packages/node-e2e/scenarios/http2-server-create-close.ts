import { once } from 'node:events'
import http2 from 'node:http2'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const server = http2.createServer((request, response) => response.end('ok'))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const client = http2.connect(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  const request = client.request({ ':path': '/' })
  request.resume()
  await once(request, 'close')
  client.close()
  await once(client, 'close')
  server.close()
  await once(server, 'close')
}
