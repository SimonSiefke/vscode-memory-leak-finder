import type { Scenario } from '../../src/types.ts'
import { create, editor, fullSync, load as loadClient, packages, settle, shortenDelay } from './vscode-languageclient/setup.ts'

export { packages }

export const load = async (importPackage: (name: string) => Promise<any>) => {
  // The background scheduler waits 500 ms between two documents.
  shortenDelay(500, 1)
  await loadClient(importPackage)
}

let onPull: (uri: string) => void = () => {}
let anchor: any
let id = 0

const nextPull = (uri: string) =>
  new Promise<void>((resolve) => {
    onPull = (pulled) => {
      if (pulled === uri) resolve()
    }
  })

const setup = async () => {
  if (anchor) return
  const { client } = create({
    capabilities: { ...fullSync, diagnosticProvider: { interFileDependencies: true, workspaceDiagnostics: false } },
    onConnection(connection) {
      connection.onRequest('textDocument/diagnostic', async ({ textDocument }: any) => {
        onPull(textDocument.uri)
        await new Promise(setImmediate)
        return { kind: 'full', items: [] }
      })
    },
  })
  await client.start()
  anchor = editor.openDocument('/workspace/anchor.txt')
  editor.openTab(anchor.uri)
  editor.setActiveDocument(anchor)
  await settle()
}

const openInBackground = async () => {
  const document = editor.openDocument(`/workspace/${id++}.txt`)
  const uri = document.uri.toString()
  const opened = nextPull(uri)
  editor.openTab(document.uri)
  await opened
  await settle()
  return { document, uri }
}
const close = (document: any) => {
  editor.closeTab(document.uri)
  editor.closeDocument(document)
}

export const scenarios: Record<string, Scenario> = {
  'open-close': {
    setup,
    async run() {
      const { document } = await openInBackground()
      close(document)
      await settle()
    },
  },
  'close-during-background-pull': {
    setup,
    async run() {
      const { document, uri } = await openInBackground()
      const pulled = nextPull(uri)
      editor.changeDocument(anchor, `change ${id}`)
      await pulled
      close(document)
      await settle()
    },
  },
}
