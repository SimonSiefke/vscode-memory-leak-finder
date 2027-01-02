import { createRequire } from 'node:module'
import net from 'node:net'
import type { Socket } from 'node:net'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { listen, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-languageserver': '11.0.2', 'vscode-languageserver-textdocument': '1.0.16' }

let ls: any
let TextDocument: any
let client: any
let server: any
let id = 0

const capabilities = {
  window: { workDoneProgress: true },
  workspace: { workspaceFolders: true, configuration: true },
  textDocument: { synchronization: { dynamicRegistration: true } },
}

const startServer = (reader: any, writer: any) => {
  const connection = ls.createConnection(reader, writer)
  const documents = new ls.TextDocuments(TextDocument)
  const notebooks = new ls.NotebookDocuments(TextDocument)
  documents.listen(connection)
  notebooks.listen(connection)
  connection.onInitialize(() => ({ capabilities: { textDocumentSync: 2 } }))
  connection.onHover((_: any, _token: any, progress: any) => {
    progress.begin('hover')
    progress.done()
    return { contents: 'hover' }
  })
  connection.listen()
  return { connection, documents, notebooks }
}

const startClient = (reader: any, writer: any) => {
  const connection = ls.createProtocolConnection(reader, writer)
  connection.onRequest('window/workDoneProgress/create', () => null)
  connection.onRequest('client/registerCapability', () => null)
  connection.onRequest('client/unregisterCapability', () => null)
  connection.onRequest('workspace/configuration', ({ items }: any) => items.map(() => ({ enabled: true })))
  connection.onRequest('window/showDocument', () => ({ success: true }))
  connection.listen()
  return connection
}

const initialize = (connection: any, processId: number | null) =>
  connection.sendRequest('initialize', { processId, rootUri: null, capabilities, workspaceFolders: null })

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-languageserver/node')
  ls = module.createConnection ? module : module.default
  // Loaded with require, because local builds have no ES module output.
  ;({ TextDocument } = createRequire(join(process.argv[3], 'index.js'))('vscode-languageserver-textdocument'))
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  server = startServer(new ls.StreamMessageReader(toServer), new ls.StreamMessageWriter(toClient))
  client = startClient(new ls.StreamMessageReader(toClient), new ls.StreamMessageWriter(toServer))
  await initialize(client, null)
}

const settled = () => client.sendRequest('textDocument/hover', { textDocument: { uri: 'file:///a' }, position: { line: 0, character: 0 } })

const cell = (uri: string) => ({ kind: 2, document: uri })
const cellText = (uri: string) => ({ uri, languageId: 'python', version: 1, text: 'print(1)' })

// Many clients on one server process.
const socketServer = (processId: number | null): Scenario => {
  let tcpServer: net.Server
  let port: number
  return {
    async setup() {
      tcpServer = net.createServer((socket: Socket) => {
        socket.on('error', noop)
        const reader = new ls.SocketMessageReader(socket)
        const { connection } = startServer(reader, new ls.SocketMessageWriter(socket))
        socket.once('close', () => connection.dispose())
      })
      port = await listen(tcpServer)
    },
    async run() {
      const socket = net.connect(port, '127.0.0.1')
      await nextEvent(socket, 'connect')
      const connection = startClient(new ls.SocketMessageReader(socket), new ls.SocketMessageWriter(socket))
      await initialize(connection, processId)
      const closed = nextEvent(socket, 'close')
      connection.dispose()
      await closed
    },
    teardown() {
      tcpServer.close()
    },
  }
}

export const scenarios: Record<string, Scenario> = {
  'text-document': {
    async run() {
      const uri = `file:///${id++}.txt`
      await client.sendNotification('textDocument/didOpen', { textDocument: cellText(uri) })
      await client.sendNotification('textDocument/didChange', { textDocument: { uri, version: 2 }, contentChanges: [{ text: 'changed' }] })
      await client.sendNotification('textDocument/didClose', { textDocument: { uri } })
      await settled()
    },
  },
  notebook: {
    async run() {
      const uri = `file:///${id++}.ipynb`
      const cells = [0, 1, 2].map((index) => `${uri}#${index}`)
      await client.sendNotification('notebookDocument/didOpen', {
        notebookDocument: { uri, notebookType: 'jupyter-notebook', version: 1, cells: [cell(cells[0]), cell(cells[1])] },
        cellTextDocuments: [cellText(cells[0]), cellText(cells[1])],
      })
      await client.sendNotification('notebookDocument/didChange', {
        notebookDocument: { uri, version: 2 },
        change: {
          cells: {
            structure: {
              array: { start: 0, deleteCount: 1, cells: [cell(cells[2])] },
              didOpen: [cellText(cells[2])],
              didClose: [{ uri: cells[0] }],
            },
            textContent: [{ document: { uri: cells[1], version: 2 }, changes: [{ text: 'changed' }] }],
          },
        },
      })
      await client.sendNotification('notebookDocument/didClose', {
        notebookDocument: { uri },
        cellTextDocuments: [{ uri: cells[1] }, { uri: cells[2] }],
      })
      await settled()
    },
  },
  progress: {
    async run() {
      const progress = await server.connection.window.createWorkDoneProgress()
      progress.begin('work', 0, 'message', true)
      progress.report(50)
      progress.done()
      await settled()
    },
  },
  'progress-cancelled': {
    async run() {
      const created = new Promise<any>((resolve) => {
        const handler = client.onRequest('window/workDoneProgress/create', ({ token }: any) => {
          handler.dispose()
          resolve(token)
          return null
        })
      })
      const progress = await server.connection.window.createWorkDoneProgress()
      progress.begin('work', 0, 'message', true)
      const cancelled = new Promise<void>((resolve) => progress.token.onCancellationRequested(resolve))
      await client.sendNotification('window/workDoneProgress/cancel', { token: await created })
      await cancelled
      progress.done()
      client.onRequest('window/workDoneProgress/create', () => null)
      await settled()
    },
  },
  registration: {
    async run() {
      const single = await server.connection.client.register(ls.DidChangeConfigurationNotification.type, { section: 'a' })
      const bulk = ls.BulkRegistration.create()
      bulk.add(ls.DidOpenTextDocumentNotification.type, { documentSelector: null })
      bulk.add(ls.DidCloseTextDocumentNotification.type, { documentSelector: null })
      const unregistration = await server.connection.client.register(bulk)
      unregistration.disposeSingle(ls.DidOpenTextDocumentNotification.type.method)
      await settled()
      unregistration.dispose()
      single.dispose()
      await settled()
    },
  },
  'workspace-requests': {
    async run() {
      await server.connection.workspace.getConfiguration({ section: 'a' })
      await server.connection.window.showDocument({ uri: 'file:///a' })
      await settled()
    },
  },
  'hover-progress': {
    run: () =>
      client.sendRequest('textDocument/hover', {
        textDocument: { uri: 'file:///a' },
        position: { line: 0, character: 0 },
        workDoneToken: id++,
      }),
  },
  'socket-server': socketServer(null),
  // The editor process stays and connects again.
  'socket-server-reconnect': socketServer(process.pid),
  'workspace-listeners': {
    async run() {
      const disposables = [
        server.connection.workspace.onDidChangeWorkspaceFolders(noop),
        server.connection.workspace.onDidRenameFiles(noop),
        server.connection.workspace.onWillDeleteFiles(() => null),
      ]
      await client.sendNotification('workspace/didChangeWorkspaceFolders', { event: { added: [], removed: [] } })
      await client.sendRequest('workspace/willDeleteFiles', { files: [{ uri: 'file:///a' }] })
      for (const disposable of disposables) disposable.dispose()
      await settled()
    },
  },
}
