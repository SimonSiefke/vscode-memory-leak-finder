import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer((request, response) => {
  request.resume()
  response.end('ok')
})
const { signal } = new AbortController()
let url = ''

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

// The long-lived signal is never aborted, so finished requests must not stay attached to it.
export const run = async () => {
  const response = await fetch(url, { method: 'POST', body: 'hello', signal })
  await response.text()
}

export const teardown = () => {
  server.closeAllConnections()
  server.close()
}
