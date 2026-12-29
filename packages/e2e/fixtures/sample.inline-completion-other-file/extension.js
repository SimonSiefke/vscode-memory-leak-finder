const vscode = require('vscode')

const scheme = 'inline-completion-other-file'

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  item.text = 'idle'
  item.show()
  let count = 0
  context.subscriptions.push(
    item,
    vscode.workspace.registerTextDocumentContentProvider(scheme, { provideTextDocumentContent: () => 'foo\n' }),
    vscode.languages.registerInlineCompletionItemProvider(
      { language: 'plaintext', scheme: 'file' },
      {
        provideInlineCompletionItems() {
          item.text = 'provided'
          const uri = vscode.Uri.from({ scheme, path: `/file-${count++}.txt` })
          const suggestion = { insertText: 'bar', isInlineEdit: true, range: new vscode.Range(0, 0, 0, 3), uri }
          // equal suggestions are only shown once
          return { items: [suggestion, { ...suggestion }] }
        },
        handleListEndOfLifetime() {
          item.text = 'idle'
        },
      },
    ),
  )
}
