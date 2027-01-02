class Disposable {
  private callback: (() => unknown) | undefined
  constructor(callback: () => unknown) {
    this.callback = callback
  }
  static from(...items: { dispose(): unknown }[]) {
    return new Disposable(() => {
      for (const item of items) item?.dispose()
    })
  }
  dispose() {
    const { callback } = this
    this.callback = undefined
    callback?.()
  }
}

export class EventEmitter {
  listeners = new Set<{ listener: (event: any) => unknown; self: unknown }>()
  event = (listener: (event: any) => unknown, self?: unknown, disposables?: Disposable[]) => {
    const entry = { listener, self }
    this.listeners.add(entry)
    const disposable = new Disposable(() => this.listeners.delete(entry))
    disposables?.push(disposable)
    return disposable
  }
  fire(event?: unknown) {
    for (const { listener, self } of [...this.listeners]) listener.call(self, event)
  }
  dispose() {
    this.listeners.clear()
  }
}

class CancellationTokenSource {
  private emitter = new EventEmitter()
  token: any = { isCancellationRequested: false, onCancellationRequested: this.emitter.event }
  cancel() {
    if (this.token.isCancellationRequested) return
    this.token.isCancellationRequested = true
    this.emitter.fire()
    this.emitter.dispose()
  }
  dispose() {
    this.emitter.dispose()
  }
}

export const createToken = () => new CancellationTokenSource()

class CancellationError extends Error {}

class Position {
  line: number
  character: number
  constructor(line: number, character: number) {
    this.line = line
    this.character = character
  }
}

class Range {
  start: Position
  end: Position
  constructor(a: any, b: any, c?: number, d?: number) {
    this.start = typeof a === 'number' ? new Position(a, b) : a
    this.end = typeof a === 'number' ? new Position(c!, d!) : b
  }
}

class Diagnostic {
  range: Range
  message: string
  severity: number
  constructor(range: Range, message: string, severity = 0) {
    this.range = range
    this.message = message
    this.severity = severity
  }
}

class CodeActionKind {
  value: string
  static Empty = new CodeActionKind('')
  static QuickFix = new CodeActionKind('quickfix')
  static Refactor = new CodeActionKind('refactor')
  static RefactorExtract = new CodeActionKind('refactor.extract')
  static RefactorInline = new CodeActionKind('refactor.inline')
  static RefactorRewrite = new CodeActionKind('refactor.rewrite')
  static Source = new CodeActionKind('source')
  static SourceOrganizeImports = new CodeActionKind('source.organizeImports')
  constructor(value: string) {
    this.value = value
  }
  append(part: string) {
    return new CodeActionKind(this.value ? `${this.value}.${part}` : part)
  }
}

// Only stores its arguments. Enough for the results of the converters.
const record = (name: string) =>
  ({
    [name]: class {
      args: unknown[]
      constructor(...args: unknown[]) {
        this.args = args
      }
    },
  })[name]

const recordNames = [
  'CallHierarchyIncomingCall',
  'CallHierarchyItem',
  'CallHierarchyOutgoingCall',
  'CodeAction',
  'CodeLens',
  'Color',
  'ColorInformation',
  'ColorPresentation',
  'CompletionItem',
  'CompletionList',
  'DiagnosticRelatedInformation',
  'DocumentHighlight',
  'DocumentLink',
  'DocumentSymbol',
  'FoldingRange',
  'Hover',
  'InlayHint',
  'InlayHintLabelPart',
  'InlineCompletionItem',
  'InlineCompletionList',
  'InlineValueEvaluatableExpression',
  'InlineValueText',
  'InlineValueVariableLookup',
  'LinkedEditingRanges',
  'Location',
  'MarkdownString',
  'ParameterInformation',
  'RelativePattern',
  'SelectionRange',
  'SemanticTokens',
  'SemanticTokensEdit',
  'SemanticTokensEdits',
  'SemanticTokensLegend',
  'SignatureHelp',
  'SignatureInformation',
  'SnippetString',
  'SnippetTextEdit',
  'SymbolInformation',
  'TabInputCustom',
  'TabInputNotebook',
  'TabInputTextDiff',
  'TextEdit',
  'TypeHierarchyItem',
  'WorkspaceEdit',
]

export class TabInputText {
  uri: unknown
  constructor(uri: unknown) {
    this.uri = uri
  }
}

export const values = {
  ...Object.fromEntries(recordNames.map((name) => [name, record(name)])),
  CancellationError,
  CancellationTokenSource,
  CodeActionKind,
  Diagnostic,
  Disposable,
  EventEmitter,
  Position,
  Range,
  TabInputText,
  CodeActionTriggerKind: { Invoke: 1, Automatic: 2 },
  CompletionItemKind: { Text: 0, TypeParameter: 24 },
  CompletionItemTag: { Deprecated: 1 },
  CompletionTriggerKind: { Invoke: 0, TriggerCharacter: 1, TriggerForIncompleteCompletions: 2 },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  DiagnosticTag: { Unnecessary: 1, Deprecated: 2 },
  DocumentHighlightKind: { Text: 0, Read: 1, Write: 2 },
  EndOfLine: { LF: 1, CRLF: 2 },
  FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
  FoldingRangeKind: { Comment: 1, Imports: 2, Region: 3 },
  InlineCompletionTriggerKind: { Invoke: 0, Automatic: 1 },
  LogLevel: { Off: 0, Trace: 1, Debug: 2, Info: 3, Warning: 4, Error: 5 },
  NotebookCellKind: { Markup: 1, Code: 2 },
  ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
  SignatureHelpTriggerKind: { Invoke: 1, TriggerCharacter: 2, ContentChange: 3 },
  SymbolKind: { File: 0, Property: 6, TypeParameter: 25 },
  SymbolTag: { Deprecated: 1 },
  TextDocumentSaveReason: { Manual: 1, AfterDelay: 2, FocusOut: 3 },
}
