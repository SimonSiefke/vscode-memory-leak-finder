const vscode = require('vscode')

const createProvider = (label) => ({
  getChildren: (element) => (element ? [] : [label]),
  getTreeItem: (element) => new vscode.TreeItem(element),
})

exports.activate = async (context) => {
  let count = 0
  let second = false
  let treeView
  const item = vscode.window.createStatusBarItem('tree-view-recreate', vscode.StatusBarAlignment.Left, 1e6)
  item.name = 'Tree View Recreate'
  const create = () => {
    treeView?.dispose()
    treeView = vscode.window.createTreeView('tree-view-recreate.first', { treeDataProvider: createProvider(`Item ${count}`) })
    item.text = `Tree view ${count}`
  }
  create()
  item.show()
  context.subscriptions.push(
    item,
    { dispose: () => treeView.dispose() },
    vscode.window.registerTreeDataProvider('tree-view-recreate.second', createProvider('Second item')),
    vscode.commands.registerCommand('tree-view-recreate.recreate', () => {
      count++
      create()
    }),
    vscode.commands.registerCommand('tree-view-recreate.toggle', async () => {
      second = !second
      await vscode.commands.executeCommand('setContext', 'tree-view-recreate.second', second)
    }),
  )
}
