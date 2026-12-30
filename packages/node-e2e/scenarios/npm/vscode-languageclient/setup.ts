import { createFakeVscode, installFakeVscode, type FakeVscode } from './fakeVscode.ts'
import { createServer, type ServerBehavior } from './server.ts'

export const packages = { 'vscode-languageclient': '12.0.0', 'vscode-uri': '3.1.0' }

export let lsp: any
export let vscode: any
export let editor: FakeVscode['controls']

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const { URI } = await importPackage('vscode-uri')
  const fake = createFakeVscode(URI)
  ;({ vscode, controls: editor } = fake)
  installFakeVscode(fake)
  lsp = await importPackage('vscode-languageclient/node')
}

/** Shortens a fixed delay of the client, so that a cycle does not have to wait for it. */
export const shortenDelay = (from: number, to: number) => {
  const { setTimeout } = globalThis
  globalThis.setTimeout = ((callback: () => void, delay: number, ...rest: []) =>
    setTimeout(callback, delay === from ? to : delay, ...rest)) as typeof setTimeout
}

export const settle = (delay = 20) => new Promise((resolve) => setTimeout(resolve, delay))

export const documentSelector = [{ language: 'plaintext' }]
export const fullSync = { textDocumentSync: { openClose: true, change: 1, save: true, willSave: true } }

type Start = () => Promise<unknown>

export const create = (behavior?: ServerBehavior, options: object = {}, wrapStart: (start: Start) => Start = (start) => start) => {
  const server = createServer(lsp, behavior)
  const client = new lsp.LanguageClient('test', 'Test', wrapStart(server.start), { documentSelector, ...options })
  return { client, server }
}

/**
 * Removes the listeners that the notebook feature of a new client adds in the constructor. They keep every client in
 * memory, which would hide whether something else of a client is released. Use it to look at a single other leak.
 */
export const removeCellListeners = <T>(createClient: () => T): T => {
  const { onDidChangeTextDocument, onDidCloseTextDocument, onDidOpenTextDocument } = editor.events
  const all = [onDidChangeTextDocument, onDidCloseTextDocument, onDidOpenTextDocument]
  const before = all.map(({ listeners }) => new Set(listeners))
  const result = createClient()
  for (const [index, { listeners }] of all.entries()) {
    for (const listener of listeners) if (!before[index].has(listener)) listeners.delete(listener)
  }
  return result
}

export const createWithoutCellListeners: typeof create = (...args) => removeCellListeners(() => create(...args))

export const nextState = (client: any, state: number) =>
  new Promise<void>((resolve) => {
    const listener = client.onDidChangeState((event: any) => {
      if (event.newState !== state) return
      listener.dispose()
      resolve()
    })
  })
