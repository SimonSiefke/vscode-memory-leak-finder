const vscode = require('vscode')

const notebookType = 'vmlf-cell-error-notebook'

const open = async (controller) => {
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'notebook.vmlf-cell-error')
  await vscode.commands.executeCommand('vscode.openWith', uri, notebookType)
  while (vscode.window.activeNotebookEditor?.notebook.uri.toString() !== uri.toString()) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  controller.updateNotebookAffinity(vscode.window.activeNotebookEditor.notebook, vscode.NotebookControllerAffinity.Preferred)
  await vscode.commands.executeCommand('notebook.selectKernel', {
    id: controller.id,
    extension: 'memory-leak-fixtures.notebook-cell-error-delete',
  })
}

const applyNotebookEdit = async (notebook, edit) => {
  const workspaceEdit = new vscode.WorkspaceEdit()
  workspaceEdit.set(notebook.uri, [edit])
  await vscode.workspace.applyEdit(workspaceEdit)
}

const run = async () => {
  const { notebook } = vscode.window.activeNotebookEditor
  const cell = new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'fail', 'plaintext')
  await applyNotebookEdit(notebook, vscode.NotebookEdit.insertCells(1, [cell]))
  await vscode.commands.executeCommand('notebook.cell.execute', {
    ranges: [{ start: 1, end: 2 }],
    document: notebook.uri,
  })
}

const deleteCell = async () => {
  const { notebook } = vscode.window.activeNotebookEditor
  const { uri } = notebook.cellAt(1).document
  // the error of the cell is shown as a problem after a short delay
  while (vscode.languages.getDiagnostics(uri).length === 0) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  await applyNotebookEdit(notebook, vscode.NotebookEdit.deleteCells(new vscode.NotebookRange(1, 2)))
}

exports.activate = (context) => {
  const controller = vscode.notebooks.createNotebookController('vmlf-cell-error-kernel', notebookType, 'Cell Error Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = (cells) => {
    for (const cell of cells) {
      const execution = controller.createNotebookCellExecution(cell)
      execution.start(Date.now())
      execution.end(false, Date.now(), {
        location: new vscode.Range(0, 0, 0, 4),
        message: 'something failed',
        name: 'FixtureError',
        stack: '',
        uri: cell.document.uri,
      })
    }
  }
  context.subscriptions.push(
    controller,
    vscode.workspace.registerNotebookSerializer(
      notebookType,
      {
        deserializeNotebook: () =>
          new vscode.NotebookData([new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'first', 'plaintext')]),
        serializeNotebook: () => new Uint8Array(),
      },
      { transientOutputs: true },
    ),
    vscode.commands.registerCommand('notebook-cell-error.open', () => open(controller)),
    vscode.commands.registerCommand('notebook-cell-error.run', run),
    vscode.commands.registerCommand('notebook-cell-error.delete', deleteCell),
  )
}
