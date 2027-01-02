import net from 'node:net'
import type { Socket } from 'node:net'
import { PassThrough } from 'node:stream'
import { expectError, listen, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-jsonrpc': '10.0.2' }

let rpc: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-jsonrpc/node')
  rpc = module.createMessageConnection ? module : module.default
}

const talk = async (clientSide: [any, any], serverSide: [any, any]) => {
  const client = rpc.createMessageConnection(...clientSide)
  const server = rpc.createMessageConnection(...serverSide)
  server.onRequest('echo', (value: any) => value)
  client.listen()
  server.listen()
  await client.sendRequest('echo', { a: 1 })
  const closed = new Promise<void>((resolve) => client.onClose(resolve))
  server.dispose()
  await closed
  client.dispose()
}

let tcpServer: net.Server
let port: number

export const scenarios: Record<string, Scenario> = {
  pipe: {
    async run() {
      const name = rpc.generateRandomPipeName()
      const transport = await rpc.createClientPipeTransport(name)
      const serverSide = rpc.createServerPipeTransport(name)
      await talk(await transport.onConnected(), serverSide)
    },
  },
  'pipe-abandoned': {
    async run() {
      const transport = await rpc.createClientPipeTransport(rpc.generateRandomPipeName())
      transport.close()
    },
  },
  socket: {
    async run() {
      const transport = await rpc.createClientSocketTransport(0)
      const serverSide = rpc.createServerSocketTransport(transport.port())
      await talk(await transport.onConnected(), serverSide)
    },
  },
  'socket-server-many-connections': {
    async setup() {
      tcpServer = net.createServer((socket: Socket) => {
        socket.on('error', noop)
        const connection = rpc.createMessageConnection(new rpc.SocketMessageReader(socket), new rpc.SocketMessageWriter(socket))
        connection.onRequest('echo', (value: any) => value)
        connection.onRequest('wait', () => new Promise(noop))
        connection.onClose(() => connection.dispose())
        connection.listen()
      })
      port = await listen(tcpServer)
    },
    async run() {
      const socket = net.connect(port, '127.0.0.1')
      await nextEvent(socket, 'connect')
      const connection = rpc.createMessageConnection(new rpc.SocketMessageReader(socket), new rpc.SocketMessageWriter(socket))
      connection.listen()
      const pending = connection.sendRequest('wait')
      await connection.sendRequest('echo', { a: 1 })
      const closed = nextEvent(socket, 'close')
      connection.dispose()
      await expectError(() => pending)
      await closed
    },
    teardown() {
      tcpServer.close()
    },
  },
  // One stream that stays while the connections on it come and go.
  'stream-reused': (() => {
    const input = new PassThrough()
    const output = new PassThrough().resume()
    input.setMaxListeners(0)
    output.setMaxListeners(0)
    return {
      async run() {
        const connection = rpc.createMessageConnection(new rpc.StreamMessageReader(input), new rpc.StreamMessageWriter(output))
        connection.listen()
        await connection.sendNotification('hello')
        connection.dispose()
      },
    }
  })(),
}
