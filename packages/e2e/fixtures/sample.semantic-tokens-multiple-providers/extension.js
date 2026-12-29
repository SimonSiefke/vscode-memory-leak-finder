const vscode = require('vscode')

const selector = { language: 'plaintext', scheme: 'file' }
const legend = new vscode.SemanticTokensLegend(['variable'])

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('semantic-tokens', vscode.StatusBarAlignment.Left, 1e6)
  let results = 0
  const update = (value) => {
    results = value
    item.text = `${results} token results`
  }
  update(0)
  item.show()
  const register = () =>
    vscode.languages.registerDocumentSemanticTokensProvider(
      selector,
      {
        provideDocumentSemanticTokens() {
          update(results + 1)
          const builder = new vscode.SemanticTokensBuilder(legend)
          builder.push(0, 0, 5, 0)
          return builder.build()
        },
      },
      legend,
    )
  context.subscriptions.push(
    item,
    register(),
    register(),
    vscode.workspace.onDidCloseTextDocument(() => update(0)),
  )
}
