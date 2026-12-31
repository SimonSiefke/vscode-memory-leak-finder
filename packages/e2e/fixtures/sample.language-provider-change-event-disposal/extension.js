const vscode = require('vscode')

const selector = { language: 'plaintext' }
const range = new vscode.Range(0, 0, 0, 5)
const legend = new vscode.SemanticTokensLegend(['class'], [])

let features = []

const enable = () => {
  const emitter = new vscode.EventEmitter()
  features = [
    emitter,
    vscode.languages.registerCodeLensProvider(selector, {
      onDidChangeCodeLenses: emitter.event,
      provideCodeLenses: () => [new vscode.CodeLens(range, { command: '', title: 'Sample Lens' })],
    }),
    vscode.languages.registerInlayHintsProvider(selector, {
      onDidChangeInlayHints: emitter.event,
      provideInlayHints: () => [new vscode.InlayHint(range.end, 'sample hint')],
    }),
    vscode.languages.registerFoldingRangeProvider(selector, {
      onDidChangeFoldingRanges: emitter.event,
      provideFoldingRanges: () => [new vscode.FoldingRange(0, 2)],
    }),
    vscode.languages.registerInlineValuesProvider(selector, {
      onDidChangeInlineValues: emitter.event,
      provideInlineValues: () => [],
    }),
    vscode.languages.registerDocumentSemanticTokensProvider(
      selector,
      {
        onDidChangeSemanticTokens: emitter.event,
        provideDocumentSemanticTokens: () => new vscode.SemanticTokensBuilder(legend).build(),
      },
      legend,
    ),
  ]
}

const disable = () => {
  for (const feature of features) {
    feature.dispose()
  }
  features = []
}

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left)
  item.name = 'Sample Language'
  item.text = 'features off'
  context.subscriptions.push(
    item,
    { dispose: disable },
    vscode.commands.registerCommand('language-provider-change-event-disposal.enable', () => {
      enable()
      item.text = 'features on'
    }),
    vscode.commands.registerCommand('language-provider-change-event-disposal.disable', () => {
      disable()
      item.text = 'features off'
    }),
  )
  item.show()
}
