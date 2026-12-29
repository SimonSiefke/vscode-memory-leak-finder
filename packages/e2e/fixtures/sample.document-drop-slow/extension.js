const vscode = require('vscode')

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  item.text = 'idle'
  item.show()
  context.subscriptions.push(
    item,
    vscode.languages.registerDocumentDropEditProvider(
      { language: 'plaintext', scheme: 'file' },
      {
        async provideDocumentDropEdits() {
          item.text = 'loading'
          await new Promise((resolve) => setTimeout(resolve, 3000))
          item.text = 'idle'
          return new vscode.DocumentDropEdit('dropped text')
        },
      },
    ),
  )
}
