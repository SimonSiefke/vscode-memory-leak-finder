const vscode = require('vscode')

const notebookType = 'vmlf-run-cell-notebook'

const runCell = async (controller) => {
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'notebook.vmlf-run-cell')
  // not openNotebookDocument: it keeps the notebook open for three minutes after the editor is closed
  await vscode.commands.executeCommand('vscode.openWith', uri, notebookType)
  while (vscode.window.activeNotebookEditor?.notebook.uri.toString() !== uri.toString()) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const { notebook } = vscode.window.activeNotebookEditor
  controller.updateNotebookAffinity(notebook, vscode.NotebookControllerAffinity.Preferred)
  await vscode.commands.executeCommand('notebook.selectKernel', {
    id: controller.id,
    extension: 'memory-leak-fixtures.notebook-run-cell-and-close',
  })
  await vscode.commands.executeCommand('notebook.cell.execute', {
    ranges: [{ start: 0, end: 1 }],
    document: uri,
  })
}

exports.activate = (context) => {
  const controller = vscode.notebooks.createNotebookController('vmlf-run-cell-kernel', notebookType, 'Run Cell Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = async (cells) => {
    for (const cell of cells) {
      const execution = controller.createNotebookCellExecution(cell)
      execution.start(Date.now())
      await execution.replaceOutput(new vscode.NotebookCellOutput([vscode.NotebookCellOutputItem.text('cell output')]))
      execution.end(true, Date.now())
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
    vscode.commands.registerCommand('notebook-run-cell.run', () => runCell(controller)),
  )
}
