import { once } from 'node:events'
import { waitForClose } from '../src/waitForClose.ts'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer(() => {})
const { signal } = new AbortController()
let port = 0

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  port = (server.address() as AddressInfo).port
}

// The long-lived signal is never aborted, so requests must remove their listeners from it.
export const run = async () => {
  const request = http.get({ port, host: '127.0.0.1', agent: false, signal, timeout: 300_000 })
  request.on('error', () => {})
  await once(server, 'request')
  request.destroy()
  await waitForClose(request)
}

export const teardown = () => {
  server.closeAllConnections()
  server.close()
}
