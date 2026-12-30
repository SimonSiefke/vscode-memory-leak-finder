const vscode = require('vscode')

const isProcessExplorer = (tab) => tab.label === 'Process Explorer'

const waitForTab = async () => {
  for (let i = 0; i < 100; i++) {
    const tab = vscode.window.tabGroups.all.flatMap((group) => group.tabs).find(isProcessExplorer)
    if (tab) {
      return tab
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('process explorer did not open')
}

exports.activate = (context) => {
  let closed = 0
  const item = vscode.window.createStatusBarItem('processExplorerFixture', vscode.StatusBarAlignment.Left, 100)
  item.text = `Process Explorer closed: ${closed}`
  item.show()
  // opens the process explorer to the side and closes it, together with its editor group,
  // while the list of processes is still loading, which takes at least one second on linux
  const openAndClose = async () => {
    await vscode.commands.executeCommand(
      'vscode.open',
      vscode.Uri.from({ scheme: 'process-explorer', path: 'default' }),
      vscode.ViewColumn.Beside,
    )
    const tab = await waitForTab()
    await vscode.window.tabGroups.close(tab)
    // the request that is still running keeps the closed editor alive until it is done
    await new Promise((resolve) => setTimeout(resolve, 3000))
    closed++
    item.text = `Process Explorer closed: ${closed}`
  }
  context.subscriptions.push(item, vscode.commands.registerCommand('processExplorerFixture.openAndClose', openAndClose))
}
