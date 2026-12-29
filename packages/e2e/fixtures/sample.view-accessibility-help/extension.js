const vscode = require('vscode')

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('viewAccessibilityHelp.sample', {
      getChildren: () => ['sample item'],
      getTreeItem: (element) => new vscode.TreeItem(element),
    }),
  )
}
