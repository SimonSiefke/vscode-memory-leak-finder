const vscode = require('vscode')

let report = () => {}

const start = () => {
  void vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Setting up tools ([Show Log](command:workbench.action.output.toggleOutput))',
    },
    (progress) => {
      report = (message) => progress.report({ message })
      report('starting')
      // The progress stays open until the window is closed.
      return new Promise(() => {})
    },
  )
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('progress-message-link.start', start),
    vscode.commands.registerCommand('progress-message-link.download', () => report('downloading')),
    vscode.commands.registerCommand('progress-message-link.install', () => report('installing')),
  )
}
