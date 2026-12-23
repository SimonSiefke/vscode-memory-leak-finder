import { once } from 'node:events'
import net from 'node:net'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

// The long-lived signal is never aborted, so closed servers must remove their listeners from it.
export const run = async () => {
  const server = net.createServer()
  server.listen({ port: 0, host: '127.0.0.1', signal })
  await once(server, 'listening')
  server.close()
  await once(server, 'close')
}
