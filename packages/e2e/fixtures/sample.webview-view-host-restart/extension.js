const vscode = require('vscode')

let resolveShown
const shown = new Promise((resolve) => {
  resolveShown = resolve
})

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('webviewViewHostRestart.view', {
      resolveWebviewView: (view) => {
        view.webview.html = '<h1>Webview View</h1>'
        resolveShown()
      },
    }),
    vscode.commands.registerCommand('webview-view-host-restart.show', async () => {
      await vscode.commands.executeCommand('webviewViewHostRestart.view.focus', { preserveFocus: true })
      // the view is resolved once in each extension host
      await shown
      vscode.window.showInformationMessage('Webview View Host Restart: view is shown')
    }),
  )
}
