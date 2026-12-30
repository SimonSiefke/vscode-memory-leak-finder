import { once } from 'node:events'
import http2 from 'node:http2'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http2.createServer()
server.on('stream', (stream: http2.ServerHttp2Stream) => {
  stream.pushStream({ ':path': '/pushed' }, (error, pushed) => {
    if (error) throw error
    pushed.respond({ ':status': 200 })
    pushed.end('pushed')
    stream.respond({ ':status': 200 })
    stream.end('ok')
  })
})
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

export const run = async () => {
  const client = http2.connect(`http://127.0.0.1:${port}`)
  const pushed = once(client, 'stream').then(async ([stream]) => {
    stream.resume()
    await once(stream, 'close')
  })
  const request = client.request({ ':path': '/' })
  request.resume()
  await Promise.all([pushed, once(request, 'close')])
  client.close()
  await once(client, 'close')
}

export const teardown = () => {
  server.close()
}
