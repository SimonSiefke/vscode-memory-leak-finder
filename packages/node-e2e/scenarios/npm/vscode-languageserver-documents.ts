import { PassThrough } from 'node:stream'
import { ignoreError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-languageserver': '11.0.2' }

let ls: any
let client: any
let server: any
let builders: Map<string, any>
let id = 0
let fail = false

const textDocuments = {
  create: (uri: string, languageId: string, version: number, text: string) => ({ uri, languageId, version, text }),
  update: (document: any, changes: any[], version: number) => ({ ...document, version, text: changes.at(-1).text }),
}
const item = (uri: string) => ({ uri, languageId: 'python', version: 1, text: 'print(1)' })

const fillTokens = (uri: string) => {
  let builder = builders.get(uri)
  if (!builder) builders.set(uri, (builder = new ls.SemanticTokensBuilder()))
  return builder
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-languageserver/node')
  ls = module.createConnection ? module : module.default
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  builders = new Map()
  server = ls.createConnection(new ls.StreamMessageReader(toServer), new ls.StreamMessageWriter(toClient))
  const documents = new ls.TextDocuments(textDocuments)
  documents.listen(server)
  documents.onDidClose(({ document }: any) => builders.delete(document.uri))
  const notebooks = new ls.NotebookDocuments(textDocuments)
  notebooks.listen(server)
  notebooks.onDidOpen(() => {
    if (fail) throw new Error('listener')
  })
  server.onInitialize(() => ({ capabilities: {} }))
  // Like the semantic tokens sample: one builder per document.
  server.languages.semanticTokens.on(({ textDocument: { uri } }: any) => {
    const builder = fillTokens(uri)
    builder.push(0, 0, 5, 0, 0)
    return builder.build()
  })
  server.languages.semanticTokens.onDelta(({ textDocument: { uri }, previousResultId }: any) => {
    const builder = fillTokens(uri)
    builder.previousResult(previousResultId)
    builder.push(0, 1, 5, 0, 0)
    return builder.buildEdits()
  })
  server.languages.diagnostics.on(() => {
    if (fail) throw new Error('diagnostics')
    return { kind: 'full', items: [] }
  })
  server.listen()

  client = ls.createProtocolConnection(new ls.StreamMessageReader(toClient), new ls.StreamMessageWriter(toServer))
  client.listen()
  await client.sendRequest('initialize', { processId: null, rootUri: null, capabilities: {} })
}

const sync = () => client.sendRequest('textDocument/diagnostic', { textDocument: { uri: 'file:///a' } })
const failing = async (use: () => Promise<unknown>) => {
  fail = true
  try {
    await use()
  } finally {
    fail = false
  }
}

export const scenarios: Record<string, Scenario> = {
  'semantic-tokens-delta': {
    async run() {
      const uri = `file:///${id++}.py`
      await client.sendNotification('textDocument/didOpen', { textDocument: item(uri) })
      let { resultId } = await client.sendRequest('textDocument/semanticTokens/full', { textDocument: { uri } })
      for (let i = 0; i < 3; i++) {
        const params = { textDocument: { uri }, previousResultId: resultId }
        ;({ resultId } = await client.sendRequest('textDocument/semanticTokens/full/delta', params))
      }
      await client.sendNotification('textDocument/didClose', { textDocument: { uri } })
      await sync()
    },
  },
  'reopen-without-close': {
    async run() {
      const uri = `file:///${id++}.py`
      await client.sendNotification('textDocument/didOpen', { textDocument: item(uri) })
      await client.sendNotification('textDocument/didOpen', { textDocument: item(uri) })
      await client.sendNotification('textDocument/didClose', { textDocument: { uri } })
      await sync()
    },
  },
  'notebook-listener-throws': {
    async run() {
      const uri = `file:///${id++}.ipynb`
      const cells = [`${uri}#0`, `${uri}#1`]
      await failing(async () => {
        const notebookDocument = { uri, notebookType: 'jupyter', version: 1, cells: cells.map((document) => ({ kind: 2, document })) }
        await client.sendNotification('notebookDocument/didOpen', { notebookDocument, cellTextDocuments: cells.map(item) })
        await ignoreError(sync)
      })
      const cellTextDocuments = cells.map((cell) => ({ uri: cell }))
      await client.sendNotification('notebookDocument/didClose', { notebookDocument: { uri }, cellTextDocuments })
      await sync()
    },
  },
}
