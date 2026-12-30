import { expectError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { create, editor, fullSync, load, packages, vscode } from './vscode-languageclient/setup.ts'

export { load, packages }

const clients = new Map<string, any>()
let id = 0
let releaseOpen: (() => void) | undefined

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

// Every scenario has its own client. The document paths select the client.
const withClient =
  (name: string, change: number, options: object = {}) =>
  async () => {
    if (clients.has(name)) return
    const { client } = create(
      {
        capabilities: { textDocumentSync: { ...fullSync.textDocumentSync, change }, executeCommandProvider: { commands: [] } },
        onConnection(connection) {
          connection.onRequest('test/slow', async (token: any) => {
            await new Promise<void>((resolve) => token.onCancellationRequested(resolve))
            return null
          })
        },
      },
      { documentSelector: [{ language: 'plaintext', pattern: `/${name}/**` }], ...options },
    )
    clients.set(name, client)
    await client.start()
  }

const slowOpen = {
  didOpen: async (document: any, next: (document: any) => Promise<void>) => {
    await new Promise<void>((resolve) => (releaseOpen = resolve))
    await next(document)
  },
}

export const scenarios: Record<string, Scenario> = {
  'open-change-save-close-full': {
    setup: withClient('full', 1),
    async run() {
      const document = editor.openDocument(`/full/${id++}.txt`)
      await settle()
      editor.changeDocument(document, 'changed')
      editor.saveDocument(document)
      await settle()
      editor.closeDocument(document)
      await settle()
    },
  },
  'open-change-close-incremental': {
    setup: withClient('incremental', 2),
    async run() {
      const document = editor.openDocument(`/incremental/${id++}.txt`)
      await settle()
      editor.changeDocument(document, 'changed')
      editor.closeDocument(document)
      await settle()
    },
  },
  'open-and-close-at-once': {
    setup: withClient('at-once', 1),
    async run() {
      const document = editor.openDocument(`/at-once/${id++}.txt`)
      editor.changeDocument(document, 'changed')
      editor.closeDocument(document)
      await settle()
    },
  },
  // An extension delays didOpen, and the document is closed in the meantime.
  'close-while-middleware-delays-open': {
    setup: withClient('middleware', 1, { middleware: slowOpen }),
    async run() {
      const document = editor.openDocument(`/middleware/${id++}.txt`)
      editor.closeDocument(document)
      await settle()
      releaseOpen!()
      await settle()
    },
  },
  'delayed-open-never-visible': {
    setup: withClient('delayed', 1, { textSynchronization: { delayOpenNotifications: true } }),
    async run() {
      const document = editor.openDocument(`/delayed/${id++}.txt`)
      await settle()
      editor.closeDocument(document)
      await settle()
    },
  },
  'cancel-request': {
    setup: withClient('cancel', 1),
    async run() {
      const source = new vscode.CancellationTokenSource()
      const request = clients.get('cancel').sendRequest('test/slow', source.token)
      await settle()
      source.cancel()
      await request
      source.dispose()
    },
  },
  'cancel-before-request-is-sent': {
    setup: withClient('cancel-early', 1),
    async run() {
      const source = new vscode.CancellationTokenSource()
      const request = clients.get('cancel-early').sendRequest('test/slow', source.token)
      source.cancel()
      await expectError(() => request)
      source.dispose()
    },
  },
  'middleware-throws-and-never-calls-next': {
    setup: withClient('throws', 1, {
      middleware: {
        didOpen: async (document: any) => {
          if (document.uri.path.endsWith('0.txt')) throw new Error('middleware')
        },
        didClose: async () => {
          throw new Error('middleware')
        },
      },
    }),
    async run() {
      const document = editor.openDocument(`/throws/${id++}.txt`)
      editor.changeDocument(document, 'changed')
      editor.closeDocument(document)
      await settle()
    },
  },
}
