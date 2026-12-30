import { once } from 'node:events'
import http2 from 'node:http2'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http2.createServer()
server.on('stream', (stream: http2.ServerHttp2Stream) => {
  stream.on('error', () => {})
  stream.respond({ ':status': 200 })
  stream.end('ok')
})
const { signal } = new AbortController()
let client: http2.ClientHttp2Session

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  client = http2.connect(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  await once(client, 'connect')
}

// The long-lived signal is never aborted, so streams must remove their listeners from it.
export const run = async () => {
  const request = client.request({ ':path': '/' }, { signal })
  request.resume()
  await once(request, 'close')
}

export const teardown = () => {
  client.destroy()
  server.close()
}
