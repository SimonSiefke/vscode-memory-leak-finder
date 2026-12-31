const vscode = require('vscode')

exports.activate = (context) => {
  let pending = 0
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  const update = (delta) => {
    pending += delta
    item.text = pending === 0 ? 'idle' : `loading ${pending}`
  }
  update(0)
  item.show()
  context.subscriptions.push(
    item,
    vscode.languages.registerDocumentLinkProvider(
      { language: 'plaintext', scheme: 'file' },
      {
        async provideDocumentLinks() {
          update(1)
          await new Promise((resolve) => setTimeout(resolve, 8000))
          update(-1)
          return [new vscode.DocumentLink(new vscode.Range(0, 0, 0, 1))]
        },
        resolveDocumentLink(link) {
          return link
        },
      },
    ),
  )
}
