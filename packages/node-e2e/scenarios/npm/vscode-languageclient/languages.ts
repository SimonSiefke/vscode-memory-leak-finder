import { matchesGlob } from 'node:path/posix'
import { values } from './values.ts'

const { Disposable } = values

/** Everything that is registered and not disposed yet, by the kind of registration. */
export const registrations = new Set<object>()

// The editor listens to the change event of a provider as long as the provider is registered.
const changeEvents = [
  'onDidChange',
  'onDidChangeCodeLenses',
  'onDidChangeFoldingRanges',
  'onDidChangeInlayHints',
  'onDidChangeInlineValues',
  'onDidChangeSemanticTokens',
]

export const registerProvider = (provider: any) => {
  const entry = { provider }
  registrations.add(entry)
  const subscriptions = changeEvents.filter((name) => provider[name]).map((name) => provider[name](() => {}))
  return new Disposable(() => {
    registrations.delete(entry)
    for (const subscription of subscriptions) subscription.dispose()
  })
}

const kinds = [
  'CallHierarchy',
  'CodeActions',
  'CodeLens',
  'Color',
  'CompletionItem',
  'Declaration',
  'Definition',
  'DocumentFormattingEdit',
  'DocumentHighlight',
  'DocumentLink',
  'DocumentRangeFormattingEdit',
  'DocumentRangeSemanticTokens',
  'DocumentSemanticTokens',
  'DocumentSymbol',
  'FoldingRange',
  'Hover',
  'Implementation',
  'InlayHints',
  'InlineCompletionItem',
  'InlineValues',
  'LinkedEditingRange',
  'OnTypeFormattingEdit',
  'Reference',
  'Rename',
  'SelectionRange',
  'SignatureHelp',
  'TypeDefinition',
  'TypeHierarchy',
]

const matches = (filter: any, document: any): boolean =>
  typeof filter === 'string'
    ? filter === '*' || filter === document.languageId
    : (!filter.language || filter.language === '*' || filter.language === document.languageId) &&
      (!filter.scheme || filter.scheme === '*' || filter.scheme === document.uri.scheme) &&
      (!filter.pattern || matchesGlob(document.uri.path, filter.pattern))

export const diagnosticCollections = new Set<object>()

class DiagnosticCollection {
  private entries = new Map<string, unknown>()
  name: string | undefined
  constructor(name?: string) {
    this.name = name
    diagnosticCollections.add(this)
  }
  set(uri: unknown, items: unknown) {
    this.entries.set(String(uri), items)
  }
  delete(uri: unknown) {
    this.entries.delete(String(uri))
  }
  get(uri: unknown) {
    return this.entries.get(String(uri))
  }
  has(uri: unknown) {
    return this.entries.has(String(uri))
  }
  clear() {
    this.entries.clear()
  }
  dispose() {
    this.clear()
    diagnosticCollections.delete(this)
  }
}

export const languages: Record<string, any> = {
  match: (selector: any, document: any) => ([selector].flat().some((filter) => matches(filter, document)) ? 10 : 0),
  createDiagnosticCollection: (name?: string) => new DiagnosticCollection(name),
  registerWorkspaceSymbolProvider: registerProvider,
}
for (const kind of kinds) languages[`register${kind}Provider`] = (_selector: unknown, provider: unknown) => registerProvider(provider)
