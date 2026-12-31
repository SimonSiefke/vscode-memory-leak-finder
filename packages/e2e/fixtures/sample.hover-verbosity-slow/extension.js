const vscode = require('vscode')

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  item.text = 'idle'
  item.show()
  context.subscriptions.push(
    item,
    vscode.languages.registerHoverProvider(
      { language: 'plaintext', scheme: 'file' },
      {
        async provideHover(_document, _position, _token, hoverContext) {
          if (!hoverContext?.verbosityDelta) {
            return new vscode.VerboseHover('short description', undefined, true, false)
          }
          item.text = 'loading'
          await new Promise((resolve) => setTimeout(resolve, 3000))
          item.text = 'idle'
          return new vscode.VerboseHover('long description', undefined, true, true)
        },
      },
    ),
  )
}
