const vscode = require('vscode')

let count = 0

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('extension-host-restart.check', () => {
      count++
      vscode.window.showInformationMessage(count === 1 ? 'Extension Host Restart: new host' : 'Extension Host Restart: same host')
    }),
  )
}
