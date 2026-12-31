const vscode = require('vscode')

const notebookType = 'vmlf-rich-outputs-notebook'

let runCount = 0

const open = async (controller) => {
  runCount = 0
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'notebook.vmlf-rich-outputs')
  await vscode.commands.executeCommand('vscode.openWith', uri, notebookType)
  while (vscode.window.activeNotebookEditor?.notebook.uri.toString() !== uri.toString()) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  controller.updateNotebookAffinity(vscode.window.activeNotebookEditor.notebook, vscode.NotebookControllerAffinity.Preferred)
  await vscode.commands.executeCommand('notebook.selectKernel', {
    id: controller.id,
    extension: 'memory-leak-fixtures.notebook-rich-outputs',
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

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const createOutputs = (count) => {
  const { error, stdout, text } = vscode.NotebookCellOutputItem
  const failure = new Error(`failure ${count}`)
  failure.stack = Array.from({ length: 60 }, (_, line) => `at step ${line} of ${count}`).join('\n')
  const lines = Array.from({ length: 60 }, (_, line) => `line ${line} of ${count}`).join('\n')
  return [
    // the scenario checks the text of the first output
    [text(`output ${count}`)],
    [error(failure)],
    [stdout(lines)],
    [new vscode.NotebookCellOutputItem(Buffer.from(png, 'base64'), 'image/png')],
    [text('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>', 'image/svg+xml')],
    [text(`<b>html ${count}</b><script>document.currentScript.dataset.count = '${count}'</script>`, 'text/html')],
    [text(`# markdown ${count}`, 'text/markdown')],
  ].map((items) => new vscode.NotebookCellOutput(items))
}

exports.activate = (context) => {
  const controller = vscode.notebooks.createNotebookController('vmlf-rich-outputs-kernel', notebookType, 'Rich Outputs Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = async (cells) => {
    for (const cell of cells) {
      runCount++
      const execution = controller.createNotebookCellExecution(cell)
      execution.start(Date.now())
      await execution.replaceOutput(createOutputs(runCount))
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
    vscode.commands.registerCommand('notebook-rich-outputs.open', () => open(controller)),
    vscode.commands.registerCommand('notebook-rich-outputs.add', addCell),
    vscode.commands.registerCommand('notebook-rich-outputs.delete', deleteCell),
  )
}
