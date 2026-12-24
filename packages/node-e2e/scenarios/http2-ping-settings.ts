import { once } from 'node:events'
import http2 from 'node:http2'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http2.createServer()
let client: http2.ClientHttp2Session

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  client = http2.connect(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  await once(client, 'connect')
}

export const run = async () => {
  await new Promise<void>((resolve, reject) => client.ping((error) => (error ? reject(error) : resolve())))
  await new Promise<void>((resolve, reject) => client.settings({ enablePush: false }, (error) => (error ? reject(error) : resolve())))
}

export const teardown = () => {
  client.destroy()
  server.close()
}
