import { once } from 'node:events'
import http2 from 'node:http2'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http2.createServer()
server.on('stream', (stream: http2.ServerHttp2Stream) => {
  stream.on('error', () => {})
  stream.respond({ ':status': 200 })
  stream.write('partial')
})
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

// Destroys the session while a request with a timeout is still open.
export const run = async () => {
  const client = http2.connect(`http://127.0.0.1:${port}`)
  const request = client.request({ ':path': '/' })
  request.setTimeout(300_000)
  await once(request, 'response')
  client.destroy()
  await once(client, 'close')
}

export const teardown = () => {
  server.close()
}
