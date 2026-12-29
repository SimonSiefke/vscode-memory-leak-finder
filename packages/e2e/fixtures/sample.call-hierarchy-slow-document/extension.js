const vscode = require('vscode')

const scheme = 'call-hierarchy-slow-document'
const selector = { language: 'plaintext', scheme: 'file' }
const range = new vscode.Range(0, 0, 0, 5)

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  item.text = 'idle'
  item.show()
  let count = 0
  const createItem = (name, uri) => new vscode.CallHierarchyItem(vscode.SymbolKind.Function, name, '', uri, range, range)
  const createSlowItem = () => createItem('other', vscode.Uri.from({ scheme, path: `/file-${count++}.txt` }))
  context.subscriptions.push(
    item,
    vscode.workspace.registerTextDocumentContentProvider(scheme, {
      async provideTextDocumentContent() {
        item.text = 'loading'
        await new Promise((resolve) => setTimeout(resolve, 4000))
        item.text = 'idle'
        return 'hello world\n'
      },
    }),
    vscode.languages.registerCallHierarchyProvider(selector, {
      prepareCallHierarchy: (document) => createItem('main', document.uri),
      provideCallHierarchyIncomingCalls: () => [new vscode.CallHierarchyIncomingCall(createSlowItem(), [range])],
      provideCallHierarchyOutgoingCalls: () => [new vscode.CallHierarchyOutgoingCall(createSlowItem(), [range])],
    }),
  )
}
