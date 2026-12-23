import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

export const runtimes = ['node', 'bun']

const server = http.createServer((request, response) => {
  response.write('partial')
})
let url = ''

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

export const run = async () => {
  const controller = new AbortController()
  const response = await fetch(url, { signal: controller.signal })
  const text = response.text().catch(() => {})
  controller.abort()
  await text
}

export const teardown = () => {
  server.closeAllConnections()
  server.close()
}
