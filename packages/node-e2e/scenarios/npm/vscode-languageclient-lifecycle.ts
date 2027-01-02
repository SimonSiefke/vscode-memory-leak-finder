import { once } from 'node:events'
import { connect, createServer as createSocketServer, type AddressInfo, type Server } from 'node:net'
import { expectError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import {
  create,
  createWithoutCellListeners,
  documentSelector,
  editor,
  fullSync,
  load,
  lsp,
  nextState,
  packages,
  removeCellListeners,
  settle,
  vscode,
} from './vscode-languageclient/setup.ts'

export { load, packages }

const clients = new Map<string, ReturnType<typeof create>>()
let shared: ReturnType<typeof create>
let socketServer: Server
let id = 0

const withClient = (name: string, behavior: Parameters<typeof create>[0], options?: () => object) => async () => {
  if (clients.has(name)) return
  const shared = create(behavior, { documentSelector: [{ language: 'plaintext', pattern: `/${name}/**` }], ...options?.() })
  clients.set(name, shared)
  await shared.client.start()
}

const refuse = (socket: any) => {
  const connection = lsp.createProtocolConnection(new lsp.StreamMessageReader(socket), new lsp.StreamMessageWriter(socket))
  connection.onRequest('initialize', () => new lsp.ResponseError(1, 'Refused'))
  connection.onError(() => {})
  connection.listen()
}

// Stays stopped after a crash.
const stayStopped = { error: () => ({ action: 1 }), closed: () => ({ action: 1, handled: true }) }

export const scenarios: Record<string, Scenario> = {
  'create-only': {
    run() {
      create()
    },
  },
  'start-dispose': {
    async run() {
      const { client } = create({ capabilities: fullSync })
      await client.start()
      await client.dispose()
    },
  },
  'restart-same-client': {
    async setup() {
      shared = create({ capabilities: fullSync })
      await shared.client.start()
    },
    async run() {
      await shared.client.restart()
    },
  },
  'visible-documents-dispose': {
    async run() {
      const { client } = createWithoutCellListeners({
        capabilities: { ...fullSync, diagnosticProvider: { interFileDependencies: false, workspaceDiagnostics: false } },
      })
      await client.start()
      await client.dispose()
    },
  },
  'crash-dispose': {
    async run() {
      const { client, server } = createWithoutCellListeners({ capabilities: fullSync }, { errorHandler: stayStopped })
      await client.start()
      const stopped = nextState(client, lsp.State.Stopped)
      server.crash()
      await stopped
      await client.dispose()
    },
  },
  // The client is running already, but it has not registered its features yet.
  'stop-while-initialized-is-sent': {
    async run() {
      const { client } = createWithoutCellListeners({ capabilities: { ...fullSync, hoverProvider: true } })
      const stopped = nextState(client, lsp.State.Running).then(() => client.stop())
      await Promise.allSettled([client.start(), stopped])
      await client.dispose()
    },
  },
  // The error handler restarts the client after a crash, but the server does not start again.
  'crash-failed-restart-dispose': {
    async run() {
      let starts = 0
      const errorHandler = { error: () => ({ action: 1 }), closed: () => ({ action: 2, handled: true }) }
      const capabilities = { ...fullSync, diagnosticProvider: { interFileDependencies: false, workspaceDiagnostics: false } }
      const { client, server } = createWithoutCellListeners({ capabilities }, { errorHandler }, (start) => () => {
        if (starts++ > 0) throw new Error('The server does not start')
        return start()
      })
      await client.start()
      const failed = nextState(client, lsp.State.StartFailed)
      server.crash()
      await failed
      await expectError(() => client.dispose())
    },
  },
  // A middleware delivers a change of a document after the client is stopped.
  'late-change-after-stop': {
    async run() {
      let release = () => {}
      const didChange = async (event: any, next: (event: any) => Promise<void>) => {
        await new Promise<void>((resolve) => (release = resolve))
        await next(event)
      }
      const { client } = createWithoutCellListeners({ capabilities: fullSync }, { middleware: { didChange } })
      await client.start()
      const document = editor.openDocument(`/workspace/${id++}.txt`)
      await settle(5)
      editor.changeDocument(document, 'changed')
      await client.dispose()
      release()
      editor.closeDocument(document)
      // Longer than the delay for sending changes.
      await settle(300)
    },
  },
  'diagnostics-before-start': {
    async run() {
      const { client } = createWithoutCellListeners({ capabilities: fullSync })
      if (!client.diagnostics) throw new Error('No diagnostic collection')
      await client.start()
      await client.dispose()
    },
  },
  'setting-monitor-dispose': {
    async run() {
      editor.settings.set('server.enabled', true)
      const { client } = createWithoutCellListeners({ capabilities: fullSync })
      const running = nextState(client, lsp.State.Running)
      const disposable = new lsp.SettingMonitor(client, 'server.enabled').start()
      await running
      await client.start()
      const stopped = nextState(client, lsp.State.Stopped)
      disposable.dispose()
      await stopped
    },
  },
  'failed-start-dispose': {
    async run() {
      const client = new lsp.LanguageClient('test', 'Test', () => Promise.reject(new Error('no server')), { documentSelector })
      await expectError(() => client.start())
      await client.dispose().catch(() => {})
    },
  },
  // A server behind a socket answers initialize with an error. The server itself keeps running.
  'socket-server-refuses-initialize': {
    async setup() {
      if (socketServer) return
      socketServer = createSocketServer(refuse)
      await once(socketServer.listen(0, '127.0.0.1'), 'listening')
    },
    async run() {
      const start = async () => {
        const socket = connect((socketServer.address() as AddressInfo).port, '127.0.0.1')
        await once(socket, 'connect')
        return { reader: socket, writer: socket }
      }
      const client = removeCellListeners(
        () =>
          new lsp.LanguageClient('test', 'Test', start, {
            documentSelector,
            errorHandler: stayStopped,
            initializationFailedHandler: () => false,
          }),
      )
      await expectError(() => client.start())
      await client.dispose().catch(() => {})
      client.outputChannel.dispose()
      await settle()
    },
    async teardown() {
      socketServer?.close()
    },
  },
  'restart-with-open-documents': {
    setup: withClient('restart', {
      capabilities: { ...fullSync, hoverProvider: true, diagnosticProvider: { interFileDependencies: true, workspaceDiagnostics: false } },
      onConnection: (connection) => connection.onRequest('textDocument/diagnostic', () => ({ kind: 'full', items: [] })),
    }),
    async run() {
      const document = editor.openDocument(`/restart/${id++}.txt`)
      editor.openTab(document.uri)
      editor.changeDocument(document, 'changed')
      await clients.get('restart')!.client.restart()
      await settle()
      editor.closeTab(document.uri)
      editor.closeDocument(document)
      await settle()
    },
  },
  'restart-with-file-watcher': {
    setup: withClient('watcher', {}, () => ({
      synchronize: { fileEvents: [vscode.workspace.createFileSystemWatcher('**/*')], configurationSection: 'test' },
    })),
    run: () => clients.get('watcher')!.client.restart(),
  },
  'crash-with-pending-request': {
    async run() {
      const { client, server } = removeCellListeners(() =>
        create(
          { capabilities: fullSync, onConnection: (connection) => connection.onRequest('test/never', () => new Promise(() => {})) },
          { errorHandler: stayStopped },
        ),
      )
      await client.start()
      const source = new vscode.CancellationTokenSource()
      const request = expectError(() => client.sendRequest('test/never', source.token))
      await settle()
      const stopped = nextState(client, lsp.State.Stopped)
      server.crash()
      await stopped
      await request
      source.dispose()
      await client.dispose()
      client.outputChannel.dispose()
    },
  },
}
