const vscode = require('vscode')

const notebookType = 'vmlf-variables-notebook'

const setup = async (context) => {
  const changed = new vscode.EventEmitter()
  const controller = vscode.notebooks.createNotebookController('vmlf-variables-kernel', notebookType, 'Variables Fixture Kernel')
  controller.supportedLanguages = ['plaintext']
  controller.executeHandler = () => {}
  controller.variableProvider = {
    onDidChangeVariables: changed.event,
    async *provideVariables(_notebook, parent) {
      if (parent) return
      for (const name of ['alpha', 'beta']) {
        yield { hasNamedChildren: false, indexedChildrenCount: 0, variable: { name, value: `${name} value` } }
      }
    },
  }
  context.subscriptions.push(changed, controller)
  const document = await vscode.workspace.openNotebookDocument(
    notebookType,
    new vscode.NotebookData([new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'cell', 'plaintext')]),
  )
  controller.updateNotebookAffinity(document, vscode.NotebookControllerAffinity.Preferred)
  await vscode.window.showNotebookDocument(document)
  // a preferred kernel is only suggested, the variables view needs a selected one
  await vscode.commands.executeCommand('notebook.selectKernel', {
    extension: context.extension.id,
    id: 'vmlf-variables-kernel',
  })
}

const enable = async () => {
  const configuration = vscode.workspace.getConfiguration('notebook')
  await configuration.update('variablesView', false, vscode.ConfigurationTarget.Global)
  await configuration.update('variablesView', true, vscode.ConfigurationTarget.Global)
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.workspace.registerNotebookSerializer(
      notebookType,
      {
        deserializeNotebook: () => new vscode.NotebookData([]),
        serializeNotebook: () => new Uint8Array(),
      },
      { transientOutputs: true },
    ),
    vscode.commands.registerCommand('notebook-variables-view.setup', () => setup(context)),
    vscode.commands.registerCommand('notebook-variables-view.show', async () => {
      await enable()
      await vscode.commands.executeCommand('workbench.notebook.variables.focus')
    }),
    vscode.commands.registerCommand('notebook-variables-view.hide', () =>
      vscode.commands.executeCommand('workbench.notebook.variables.removeView'),
    ),
  )
}
