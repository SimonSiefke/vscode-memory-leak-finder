const vscode = require('vscode')

const notebookType = 'vmlf-failed-cell-notebook'

let counter = 0

const runInNewNotebook = async (controller) => {
  const folder = vscode.workspace.workspaceFolders[0].uri
  counter++
  const uri = vscode.Uri.joinPath(folder, `notebook-${counter}.vmlf-failed-cell`)
  await vscode.workspace.fs.writeFile(uri, new Uint8Array())
  // not openNotebookDocument: it keeps the notebook open for three minutes after the editor is closed
  await vscode.commands.executeCommand('vscode.openWith', uri, notebookType)
  while (vscode.window.activeNotebookEditor?.notebook.uri.toString() !== uri.toString()) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  controller.updateNotebookAffinity(vscode.window.activeNotebookEditor.notebook, vscode.NotebookControllerAffinity.Preferred)
  await vscode.commands.executeCommand('notebook.selectKernel', {
    id: controller.id,
    extension: 'memory-leak-fixtures.notebook-failed-cell-close',
  })
  await vscode.commands.executeCommand('notebook.cell.execute', {
    ranges: [{ start: 0, end: 1 }],
    document: uri,
  })
}

exports.activate = (context) => {
  const controller = vscode.notebooks.createNotebookController('vmlf-failed-cell-kernel', notebookType, 'Failed Cell Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = (cells) => {
    for (const cell of cells) {
      const execution = controller.createNotebookCellExecution(cell)
      execution.start(Date.now())
      execution.end(false, Date.now())
    }
  }
  context.subscriptions.push(
    controller,
    vscode.workspace.registerNotebookSerializer(
      notebookType,
      {
        deserializeNotebook: () =>
          new vscode.NotebookData([new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'cell', 'plaintext')]),
        serializeNotebook: () => new Uint8Array(),
      },
      { transientOutputs: true },
    ),
    vscode.commands.registerCommand('notebook-failed-cell.run', () => runInNewNotebook(controller)),
  )
}
