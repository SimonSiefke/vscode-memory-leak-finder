import type { Scenario } from '../../src/types.ts'
import { create, editor, fullSync, load, lsp, packages, settle, vscode } from './vscode-languageclient/setup.ts'

export { load, packages }

const clients = new Map<string, ReturnType<typeof create>>()
let id = 0

const withClient = (name: string, behavior: Parameters<typeof create>[0]) => async () => {
  if (clients.has(name)) return
  const shared = create(behavior)
  clients.set(name, shared)
  await shared.client.start()
}

const providers: Record<string, string> = {
  callHierarchyProvider: 'prepareCallHierarchy',
  typeHierarchyProvider: 'prepareTypeHierarchy',
  codeLensProvider: 'provideCodeLenses',
  colorProvider: 'provideDocumentColors',
  documentLinkProvider: 'provideDocumentLinks',
  foldingRangeProvider: 'provideFoldingRanges',
  inlayHintProvider: 'provideInlayHints',
  inlineValueProvider: 'provideInlineValues',
  inlineCompletionProvider: 'provideInlineCompletionItems',
}
const refreshes = ['semanticTokens', 'codeLens', 'inlayHint', 'inlineValue', 'foldingRange']

const requestServer = {
  capabilities: {
    ...fullSync,
    ...Object.fromEntries(Object.keys(providers).map((name) => [name, true])),
    codeLensProvider: {},
    documentLinkProvider: {},
    semanticTokensProvider: { legend: { tokenTypes: [], tokenModifiers: [] }, full: { delta: true }, range: true },
  },
  onConnection: (connection: any) =>
    connection.onRequest((_method: string, _params: unknown, token: any) => {
      if (mode === 'fail') throw new Error('failed')
      if (mode === 'cancel')
        return new Promise((_, reject) => token.onCancellationRequested(() => reject(new lsp.ResponseError(-32800, 'cancelled'))))
      return null
    }),
}

let mode: 'answer' | 'fail' | 'cancel' = 'answer'
const requests = (requestMode: typeof mode): Scenario => ({
  setup: withClient('requests', requestServer),
  async run() {
    mode = requestMode
    const document = editor.openDocument(`/workspace/${id++}.txt`)
    const position = new vscode.Position(0, 0)
    const range = new vscode.Range(0, 0, 0, 1)
    const context = { triggerKind: 0, frameId: 1, stoppedLocation: range }
    const results: Promise<unknown>[] = []
    const sources: any[] = []
    let called = 0
    const call = (provider: any, method: string, ...args: unknown[]) => {
      if (!provider[method]) return
      called++
      const source = new vscode.CancellationTokenSource()
      sources.push(source)
      results.push(Promise.resolve(provider[method](document, ...args, source.token)).catch(() => {}))
    }
    for (const { provider } of [...editor.registrations] as any[]) {
      for (const method of Object.values(providers)) {
        if (method === 'provideInlineCompletionItems' || method === 'provideInlineValues') call(provider, method, range, context)
        else if (method === 'provideInlayHints') call(provider, method, range)
        else if (method.startsWith('prepare')) call(provider, method, position)
        else if (method === 'provideFoldingRanges') call(provider, method, {})
        else call(provider, method)
      }
      call(provider, 'provideDocumentSemanticTokens')
      call(provider, 'provideDocumentSemanticTokensEdits', 'previous')
      call(provider, 'provideDocumentRangeSemanticTokens', range)
    }
    if (called < 12) throw new Error(`Only ${called} provider calls`)
    if (requestMode === 'cancel') {
      await settle(5)
      for (const source of sources) source.cancel()
    }
    await Promise.all(results)
    const { connection } = clients.get('requests')!.server
    for (const name of refreshes) await connection.sendRequest(`workspace/${name}/refresh`)
    editor.closeDocument(document)
    await settle(5)
  },
})

const progress = (end: (connection: any, token: string) => Promise<void> | void): Scenario => ({
  setup: withClient('progress', { capabilities: fullSync }),
  async run() {
    const { connection } = clients.get('progress')!.server
    const token = `progress-${id++}`
    await connection.sendRequest('window/workDoneProgress/create', { token })
    await end(connection, token)
    await connection.sendProgress(lsp.WorkDoneProgress.type, token, { kind: 'end' })
    await settle(5)
  },
})

export const scenarios: Record<string, Scenario> = {
  'requests-answered': requests('answer'),
  'requests-failed': requests('fail'),
  'requests-cancelled': requests('cancel'),
  'progress-begin-end': progress(async (connection, token) => {
    await connection.sendProgress(lsp.WorkDoneProgress.type, token, { kind: 'begin', title: 'test', cancellable: true })
    await connection.sendProgress(lsp.WorkDoneProgress.type, token, { kind: 'report', percentage: 50 })
  }),
  'progress-end-without-begin': progress(() => {}),
}
