import net from 'node:net'
import type { Socket } from 'node:net'
import { PassThrough } from 'node:stream'
import { expectError, ignoreError, listen, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-languageserver': '11.0.2' }

let ls: any
let tcpServer: net.Server
let port: number
let id = 0

const textDocuments = {
  create: (uri: string, languageId: string, version: number, text: string) => ({ uri, languageId, version, text }),
  update: (document: any, changes: any[], version: number) => ({ ...document, version, text: changes.at(-1).text }),
}
const capabilities = { window: { workDoneProgress: true }, workspace: { workspaceFolders: true, configuration: true } }
const position = { textDocument: { uri: 'file:///a' }, position: { line: 0, character: 0 } }

const addServerHandlers = (connection: any, isClosed: () => boolean) => {
  connection.onInitialize(() => ({ capabilities: {} }))
  // Work in the background that is still running when the client goes away.
  connection.onNotification('test/index', async () => {
    const progress = await connection.window.createWorkDoneProgress()
    try {
      progress.begin('Indexing', 0, undefined, true)
      while (!isClosed()) await new Promise((resolve) => setImmediate(resolve))
      progress.report(100)
    } finally {
      progress.done()
    }
  })
  connection.onNotification('test/index-with-configuration', async () => {
    const progress = await connection.window.createWorkDoneProgress()
    try {
      progress.begin('Indexing', 0, undefined, true)
      await connection.workspace.getConfiguration('a')
    } catch {
    } finally {
      progress.done()
    }
  })
  connection.onExecuteCommand(async ({ command }: any) => {
    if (command === 'never') return new Promise(noop)
    return null
  })
  connection.onReferences(async (_: any, token: any, progress: any, partial: any) => {
    progress.begin('References')
    partial?.report([])
    await new Promise<void>((resolve) => (token.isCancellationRequested ? resolve() : token.onCancellationRequested(() => resolve())))
    progress.done()
    return null
  })
  connection.onHover((_: any, _token: any, progress: any) => {
    progress.begin('Hover')
    throw new Error('hover')
  })
}

const addClientHandlers = (connection: any) => {
  connection.onRequest('window/workDoneProgress/create', () => null)
  connection.onRequest('client/registerCapability', () => {
    throw new Error('rejected')
  })
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-languageserver/node')
  ls = module.createConnection ? module : module.default
  tcpServer = net.createServer((socket: Socket) => {
    let closed = false
    socket.on('error', noop)
    const connection = ls.createConnection(new ls.SocketMessageReader(socket), new ls.SocketMessageWriter(socket))
    addServerHandlers(connection, () => closed)
    socket.once('close', () => {
      closed = true
      connection.dispose()
    })
    connection.listen()
  })
  port = await listen(tcpServer)
}

// One client whose connection breaks while the server works for it.
const disconnect = (use: (client: any, socket: Socket) => Promise<void>): Scenario => ({
  async run() {
    const accepted = new Promise<Socket>((resolve) => tcpServer.once('connection', resolve))
    const socket = net.connect(port, '127.0.0.1')
    socket.on('error', noop)
    const serverClosed = nextEvent(await accepted, 'close')
    const client = ls.createProtocolConnection(new ls.SocketMessageReader(socket), new ls.SocketMessageWriter(socket))
    client.onError(noop)
    addClientHandlers(client)
    client.listen()
    await client.sendRequest('initialize', { processId: null, rootUri: null, capabilities })
    await use(client, socket)
    client.dispose()
    await serverClosed
  },
})

const execute = (client: any, command: string) => ignoreError(() => client.sendRequest('workspace/executeCommand', { command }))

// One connection that stays, with cycles on top of it.
const pair = () => {
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const server = ls.createConnection(new ls.StreamMessageReader(toServer), new ls.StreamMessageWriter(toClient))
  const client = ls.createProtocolConnection(new ls.StreamMessageReader(toClient), new ls.StreamMessageWriter(toServer))
  addServerHandlers(server, () => false)
  addClientHandlers(client)
  server.listen()
  client.listen()
  return { server, client }
}
const longLived = (cycle: (connections: any) => Promise<unknown>): Scenario => {
  let connections: any
  return {
    async setup() {
      connections = pair()
      await connections.client.sendRequest('initialize', { processId: null, rootUri: null, capabilities })
    },
    run: () => cycle(connections),
    teardown() {
      connections.client.dispose()
      connections.server.dispose()
    },
  }
}

export const scenarios: Record<string, Scenario> = {
  'disconnect-during-progress': disconnect(async (client) => {
    const begun = new Promise<void>((resolve) => client.onUnhandledProgress(() => resolve()))
    await client.sendNotification('test/index')
    await begun
  }),
  'disconnect-while-server-waits-for-client': disconnect(async (client) => {
    const asked = new Promise<void>((resolve) =>
      client.onRequest('workspace/configuration', () => {
        resolve()
        return new Promise(noop)
      }),
    )
    await client.sendNotification('test/index-with-configuration')
    await asked
  }),
  'disconnect-handler-never-settles': disconnect(async (client) => {
    execute(client, 'never')
    await execute(client, 'other')
  }),
  'disconnect-inside-message': disconnect(async (_, socket) => {
    await new Promise((resolve) => socket.write('Content-Length: 1000\r\n\r\n{"jsonrpc"', resolve))
    socket.destroy()
  }),
  'registration-rejected': longLived(async ({ server }) => {
    const bulk = ls.BulkRegistration.create()
    bulk.add(ls.DidOpenTextDocumentNotification.type, { documentSelector: null })
    await expectError(() => server.client.register(bulk))
    await expectError(() => server.client.register(ls.DidChangeConfigurationNotification.type))
    await expectError(() => server.client.register(ls.BulkUnregistration.create(), ls.DidChangeConfigurationNotification.type))
  }),
  'requests-rejected': longLived(async ({ server }) => {
    await expectError(() => server.workspace.getConfiguration('a'))
    await expectError(() => server.workspace.getWorkspaceFolders())
    await expectError(() => server.languages.semanticTokens.refresh())
    await expectError(() => server.languages.diagnostics.refresh())
    await expectError(() => server.languages.inlayHint.refresh())
  }),
  'partial-result-cancelled': longLived(async ({ client }) => {
    const source = new ls.CancellationTokenSource()
    const partialResultToken = `partial-${id++}`
    const reported = new Promise<void>((resolve) => {
      const progress = client.onProgress(ls.ReferencesRequest.partialResult, partialResultToken, () => {
        progress.dispose()
        resolve()
      })
    })
    const response = client.sendRequest(
      'textDocument/references',
      { ...position, context: {}, partialResultToken, workDoneToken: `work-${id++}` },
      source.token,
    )
    await reported
    source.cancel()
    await response
  }),
  'work-done-handler-throws': longLived(({ client }) =>
    expectError(() => client.sendRequest('textDocument/hover', { ...position, workDoneToken: `work-${id++}` })),
  ),
  'documents-listen-again': longLived(async ({ server, client }) => {
    const documents = new ls.TextDocuments(textDocuments)
    const notebooks = new ls.NotebookDocuments(textDocuments)
    documents.listen(server)
    notebooks.listen(server)
    const first = [documents.listen(server), notebooks.listen(server)]
    for (const disposable of first) disposable.dispose()
    const second = [documents.listen(server), notebooks.listen(server)]
    const opened = new Promise((resolve) => documents.onDidOpen(resolve))
    await client.sendNotification('textDocument/didOpen', { textDocument: { uri: 'file:///a', languageId: 'a', version: 1, text: '' } })
    await opened
    for (const disposable of second) disposable.dispose()
  }),
}
