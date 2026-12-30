const vscode = require('vscode')

let opened = false

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('open-documents.open', async () => {
      const folder = vscode.Uri.joinPath(context.globalStorageUri, `${Date.now()}`)
      for (const name of ['a.txt', 'b.txt']) {
        const uri = vscode.Uri.joinPath(folder, name)
        await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(`${name}\n`))
        await vscode.workspace.openTextDocument(uri)
      }
      opened = true
      vscode.window.showInformationMessage('Open Documents: two files are open')
    }),
    vscode.commands.registerCommand('open-documents.check', () => {
      vscode.window.showInformationMessage(opened ? 'Open Documents: same extension host' : 'Open Documents: new extension host')
    }),
  )
}
