const vscode = require('vscode')

const type = 'untitled-empty-test'

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.workspace.registerNotebookSerializer(type, {
      deserializeNotebook: () => new vscode.NotebookData([]),
      serializeNotebook: () => new Uint8Array(),
    }),
    vscode.commands.registerCommand('notebook-untitled-empty.open', async () => {
      const notebook = await vscode.workspace.openNotebookDocument(type)
      await vscode.window.showNotebookDocument(notebook)
      void vscode.window.showInformationMessage('Notebook Untitled Empty: open complete')
    }),
  )
}
