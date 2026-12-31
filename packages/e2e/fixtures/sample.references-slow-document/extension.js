const vscode = require('vscode')

const scheme = 'references-slow-document'

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  item.text = 'idle'
  item.show()
  let count = 0
  context.subscriptions.push(
    item,
    vscode.workspace.registerTextDocumentContentProvider(scheme, {
      async provideTextDocumentContent() {
        item.text = 'loading'
        await new Promise((resolve) => setTimeout(resolve, 3000))
        item.text = 'idle'
        return 'hello world\n'
      },
    }),
    vscode.languages.registerReferenceProvider(
      { language: 'plaintext', scheme: 'file' },
      {
        provideReferences: () => [
          new vscode.Location(vscode.Uri.from({ scheme, path: `/file-${count++}.txt` }), new vscode.Range(0, 0, 0, 5)),
        ],
      },
    ),
  )
}
