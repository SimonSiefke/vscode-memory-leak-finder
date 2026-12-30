const vscode = require('vscode')

let count = 0

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('port-attributes-restart.register', () => {
      count++
      context.subscriptions.push(
        vscode.workspace.registerPortAttributesProvider({ portRange: [40_000, 40_001] }, { providePortAttributes: () => undefined }),
      )
      vscode.window.showInformationMessage(
        count === 1 ? 'Port Attributes Restart: provider in new host' : 'Port Attributes Restart: provider in same host',
      )
    }),
  )
}
