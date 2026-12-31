const vscode = require('vscode')

const type = 'untitled-content-test'

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.workspace.registerNotebookSerializer(type, {
      deserializeNotebook: () => new vscode.NotebookData([]),
      serializeNotebook: () => new Uint8Array(),
    }),
    vscode.commands.registerCommand('notebook-untitled-content.open', async () => {
      // the content is the same as that of a new notebook, so there are no unsaved changes
      const notebook = await vscode.workspace.openNotebookDocument(type, new vscode.NotebookData([]))
      await vscode.window.showNotebookDocument(notebook)
      void vscode.window.showInformationMessage('Notebook Untitled Content: open complete')
    }),
  )
}
