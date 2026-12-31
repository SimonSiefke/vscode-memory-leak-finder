const vscode = require('vscode')

exports.activate = (context) => {
  let visible = false
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('view-container-toggle.view', {
      getChildren: (element) => (element ? [] : ['Item']),
      getTreeItem: (element) => new vscode.TreeItem(element),
    }),
    vscode.commands.registerCommand('view-container-toggle.toggle', async () => {
      visible = !visible
      await vscode.commands.executeCommand('setContext', 'view-container-toggle.visible', visible)
    }),
  )
}
