import { PassThrough } from 'node:stream'

export interface ServerBehavior {
  readonly capabilities?: object
  /** Called for every new connection, before it starts to listen. */
  onConnection?(connection: any): void
}

/** A language server in the same process. It talks to the client over two in-memory streams. */
export const createServer = (lsp: any, { capabilities = {}, onConnection }: ServerBehavior = {}) => {
  let resolveInitialized: (connection: any) => void
  const server = {
    connection: undefined as any,
    initialized: undefined as unknown as Promise<any>,
    crash: () => {},
    // Passed to the client as server options.
    start: async () => {
      const toServer = new PassThrough()
      const toClient = new PassThrough()
      const connection = lsp.createProtocolConnection(new lsp.StreamMessageReader(toServer), new lsp.StreamMessageWriter(toClient))
      server.initialized = new Promise((resolve) => (resolveInitialized = resolve))
      server.connection = connection
      server.crash = () => {
        connection.dispose()
        toClient.destroy()
        toServer.destroy()
      }
      connection.onRequest('initialize', () => ({ capabilities }))
      connection.onNotification('initialized', () => resolveInitialized(connection))
      connection.onRequest('shutdown', () => null)
      connection.onNotification('exit', () => {
        connection.dispose()
        toClient.end()
      })
      onConnection?.(connection)
      connection.listen()
      return { reader: toClient, writer: toServer }
    },
  }
  return server
}
