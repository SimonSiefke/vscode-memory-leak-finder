import net from 'node:net'
import type { Socket } from 'node:net'
import { PassThrough } from 'node:stream'
import { MessageChannel, Worker } from 'node:worker_threads'
import { expectError, ignoreError, listen, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-jsonrpc': '10.0.2' }

let rpc: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-jsonrpc/node')
  rpc = module.createMessageConnection ? module : module.default
}

const pair = (options?: any) => {
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const server = rpc.createMessageConnection(
    new rpc.StreamMessageReader(toServer),
    new rpc.StreamMessageWriter(toClient),
    undefined,
    options,
  )
  const client = rpc.createMessageConnection(
    new rpc.StreamMessageReader(toClient),
    new rpc.StreamMessageWriter(toServer),
    undefined,
    options,
  )
  for (const connection of [server, client]) connection.onError(noop)
  server.onRequest('echo', (value: any) => value)
  server.onRequest('wait', (token: any) => new Promise<null>((resolve) => token.onCancellationRequested(() => resolve(null))))
  return { server, client, toServer, toClient }
}

let connections: ReturnType<typeof pair>

export const scenarios: Record<string, Scenario> = {
  'dispose-in-handler': {
    async run() {
      const { server, client, toServer, toClient } = pair()
      server.onRequest('exit', () => {
        server.dispose()
        return null
      })
      server.listen()
      client.listen()
      const queued = client.sendRequest('exit').catch(noop)
      const more = [1, 2, 3].map((value) => client.sendRequest('echo', value).catch(noop))
      await new Promise((resolve) => server.onDispose(resolve))
      client.dispose()
      await Promise.all([queued, ...more])
      toServer.destroy()
      toClient.destroy()
    },
  },
  'encode-error': {
    setup() {
      connections = pair()
      connections.server.listen()
      connections.client.listen()
    },
    async run() {
      const circular: any = {}
      circular.self = circular
      await expectError(() => connections.client.sendRequest('echo', circular))
      await expectError(() => connections.client.sendNotification('echo', circular))
    },
    teardown() {
      connections.client.dispose()
      connections.server.dispose()
    },
  },
  'socket-breaks-inside-message': {
    async run() {
      const server = net.createServer()
      const port = await listen(server)
      const accepted = nextEvent(server, 'connection')
      const socket: Socket = net.connect(port, '127.0.0.1')
      const peer: Socket = await accepted
      peer.on('error', noop)
      const connection = rpc.createMessageConnection(new rpc.SocketMessageReader(socket), new rpc.SocketMessageWriter(socket))
      connection.onError(noop)
      connection.listen()
      const response = connection.sendRequest('echo', 1)
      const closed = new Promise<void>((resolve) => connection.onClose(resolve))
      await nextEvent(peer, 'data')
      peer.write('Content-Length: 1000\r\n\r\n{"jsonrpc"', () => peer.destroy())
      await closed
      connection.dispose()
      await expectError(() => response)
      await new Promise((resolve) => server.close(resolve))
    },
  },
  worker: {
    async run() {
      const worker = new Worker(
        `const { parentPort } = require('node:worker_threads')
         parentPort.on('message', ({ id, params }) => parentPort.postMessage({ jsonrpc: '2.0', id, result: params }))`,
        { eval: true },
      )
      const connection = rpc.createMessageConnection(new rpc.PortMessageReader(worker), new rpc.PortMessageWriter(worker))
      connection.listen()
      await connection.sendRequest('echo', { a: 1 })
      connection.dispose()
      await worker.terminate()
    },
  },
  port: {
    async run() {
      const { port1, port2 } = new MessageChannel()
      const [client, server] = [port1, port2].map((port) =>
        rpc.createMessageConnection(new rpc.PortMessageReader(port), new rpc.PortMessageWriter(port)),
      )
      server.onRequest('echo', (value: any) => value)
      client.listen()
      server.listen()
      await client.sendRequest('echo', { a: 1 })
      const closed = new Promise<void>((resolve) => client.onClose(resolve))
      port2.close()
      await closed
      client.dispose()
      server.dispose()
    },
  },
  // Requests in both directions and new handlers while the connection is disposed.
  'dispose-under-load': {
    async run() {
      const { client, server } = pair({ maxParallelism: 2 })
      client.onRequest('ask', () => new Promise(noop))
      server.listen()
      client.listen()
      const source = new rpc.CancellationTokenSource()
      const requests = Array.from({ length: 10 }, (_, index) =>
        ignoreError(() => client.sendRequest('wait', index % 2 ? source.token : undefined)),
      )
      requests.push(ignoreError(() => server.sendRequest('ask', source.token)))
      client.onDispose(() => ignoreError(() => client.sendNotification('late')))
      await new Promise((resolve) => setImmediate(resolve))
      source.cancel()
      client.dispose()
      server.dispose()
      await Promise.all(requests)
    },
  },
}
