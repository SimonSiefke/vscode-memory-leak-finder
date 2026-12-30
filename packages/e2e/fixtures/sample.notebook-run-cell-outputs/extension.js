const vscode = require('vscode')

const notebookType = 'vmlf-cell-outputs-notebook'

let runCount = 0

const open = async (controller) => {
  runCount = 0
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'notebook.vmlf-cell-outputs')
  await vscode.commands.executeCommand('vscode.openWith', uri, notebookType)
  while (vscode.window.activeNotebookEditor?.notebook.uri.toString() !== uri.toString()) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  controller.updateNotebookAffinity(vscode.window.activeNotebookEditor.notebook, vscode.NotebookControllerAffinity.Preferred)
  await vscode.commands.executeCommand('notebook.selectKernel', {
    id: controller.id,
    extension: 'memory-leak-fixtures.notebook-run-cell-outputs',
  })
}

const run = async () => {
  await vscode.commands.executeCommand('notebook.cell.execute', {
    ranges: [{ start: 0, end: 1 }],
    document: vscode.window.activeNotebookEditor.notebook.uri,
  })
}

exports.activate = (context) => {
  const controller = vscode.notebooks.createNotebookController('vmlf-cell-outputs-kernel', notebookType, 'Cell Outputs Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = async (cells) => {
    for (const cell of cells) {
      runCount++
      const execution = controller.createNotebookCellExecution(cell)
      execution.start(Date.now())
      await execution.replaceOutput(new vscode.NotebookCellOutput([vscode.NotebookCellOutputItem.text(`output ${runCount}`)]))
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
    vscode.commands.registerCommand('notebook-cell-outputs.open', () => open(controller)),
    vscode.commands.registerCommand('notebook-cell-outputs.run', run),
  )
}
