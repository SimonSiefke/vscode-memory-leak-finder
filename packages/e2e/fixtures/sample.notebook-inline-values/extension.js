const vscode = require('vscode')

const notebookType = 'vmlf-inline-values-notebook'

let runCount = 0

const open = async (controller) => {
  runCount = 0
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'notebook.vmlf-inline-values')
  await vscode.commands.executeCommand('vscode.openWith', uri, notebookType)
  while (vscode.window.activeNotebookEditor?.notebook.uri.toString() !== uri.toString()) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  controller.updateNotebookAffinity(vscode.window.activeNotebookEditor.notebook, vscode.NotebookControllerAffinity.Preferred)
  await vscode.commands.executeCommand('notebook.selectKernel', {
    id: controller.id,
    extension: 'memory-leak-fixtures.notebook-inline-values',
  })
}

const applyNotebookEdit = async (notebook, edit) => {
  const workspaceEdit = new vscode.WorkspaceEdit()
  workspaceEdit.set(notebook.uri, [edit])
  await vscode.workspace.applyEdit(workspaceEdit)
}

const addCell = async () => {
  const { notebook } = vscode.window.activeNotebookEditor
  const cell = new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'cell', 'plaintext')
  await applyNotebookEdit(notebook, vscode.NotebookEdit.insertCells(1, [cell]))
  await vscode.commands.executeCommand('notebook.cell.execute', {
    ranges: [{ start: 1, end: 2 }],
    document: notebook.uri,
  })
}

const deleteCell = async () => {
  const { notebook } = vscode.window.activeNotebookEditor
  await applyNotebookEdit(notebook, vscode.NotebookEdit.deleteCells(new vscode.NotebookRange(1, 2)))
}

exports.activate = (context) => {
  const controller = vscode.notebooks.createNotebookController('vmlf-inline-values-kernel', notebookType, 'Inline Values Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = async (cells) => {
    for (const cell of cells) {
      runCount++
      const execution = controller.createNotebookCellExecution(cell)
      execution.start(Date.now())
      execution.end(true, Date.now())
    }
  }
  context.subscriptions.push(
    controller,
    vscode.languages.registerInlineValuesProvider(
      { notebookType, language: 'plaintext' },
      {
        provideInlineValues: (document) => [new vscode.InlineValueText(document.lineAt(0).range, `value ${runCount}`)],
      },
    ),
    vscode.workspace.registerNotebookSerializer(
      notebookType,
      {
        deserializeNotebook: () =>
          new vscode.NotebookData([new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'cell', 'plaintext')]),
        serializeNotebook: () => new Uint8Array(),
      },
      { transientOutputs: true },
    ),
    vscode.commands.registerCommand('notebook-inline-values.open', () => open(controller)),
    vscode.commands.registerCommand('notebook-inline-values.add', addCell),
    vscode.commands.registerCommand('notebook-inline-values.delete', deleteCell),
  )
}
