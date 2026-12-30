import type { Scenario } from '../../src/types.ts'
import { create, editor, fullSync, load, lsp, nextState, packages, settle } from './vscode-languageclient/setup.ts'

export { load, packages }

let started = false
let waiting: ReturnType<typeof create> | undefined
let failing = false
let onPull = () => {}
let id = 0

const nextPull = () => new Promise<void>((resolve) => (onPull = resolve))

const setup = async () => {
  if (started) return
  started = true
  const { client } = create({
    capabilities: { ...fullSync, diagnosticProvider: { interFileDependencies: false, workspaceDiagnostics: true } },
    onConnection(connection) {
      connection.onRequest('workspace/diagnostic', () => ({ items: [] }))
      connection.onRequest('textDocument/diagnostic', () => {
        onPull()
        if (failing) throw new Error('The file does not exist')
        return { kind: 'full', items: [] }
      })
    },
  })
  await client.start()
}

const openAndClose = async (failLastPull: boolean) => {
  failing = false
  const opened = nextPull()
  const document = editor.openDocument(`/workspace/${id++}.txt`)
  editor.openTab(document.uri)
  editor.setActiveDocument(document)
  await opened
  await settle()
  // The client pulls a last time when the document is closed.
  failing = failLastPull
  const pulled = nextPull()
  editor.closeTab(document.uri)
  editor.setActiveDocument(undefined)
  editor.closeDocument(document)
  await pulled
  await settle()
}

// The server keeps a workspace pull open until it has something to report, as the protocol suggests.
const setupWaiting = async () => {
  if (waiting) return
  waiting = create(
    {
      capabilities: { diagnosticProvider: { interFileDependencies: false, workspaceDiagnostics: true } },
      onConnection: (connection) => connection.onRequest('workspace/diagnostic', () => new Promise(() => {})),
    },
    { errorHandler: { error: () => ({ action: 1 }), closed: () => ({ action: 2, handled: true }) } },
  )
  await waiting.client.start()
}

export const scenarios: Record<string, Scenario> = {
  'open-close': { setup, run: () => openAndClose(false) },
  'close-when-last-pull-fails': { setup, run: () => openAndClose(true) },
  'crash-during-workspace-pull': {
    setup: setupWaiting,
    async run() {
      const { client, server } = waiting!
      const running = nextState(client, lsp.State.Running)
      server.crash()
      await running
      await settle()
    },
  },
  'restart-during-workspace-pull': {
    setup: setupWaiting,
    async run() {
      await waiting!.client.restart()
      await settle()
    },
  },
}
