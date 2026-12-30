const vscode = require('vscode')

const never = () => new Promise(() => {})
const file = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const steps = {
  customEditor: async () => {
    const registration = vscode.window.registerCustomEditorProvider('editorsInUse.custom', {
      openCustomDocument: (uri) => ({ dispose() {}, uri }),
      resolveCustomEditor: (document, panel) => {
        panel.webview.html = '<h1>custom editor in use</h1>'
      },
    })
    await vscode.commands.executeCommand('vscode.openWith', file('file.in-use-custom'), 'editorsInUse.custom', {
      preserveFocus: true,
      preview: false,
    })
    return registration
  },
  fileSystem: async () => {
    const emitter = new vscode.EventEmitter()
    const registration = vscode.workspace.registerFileSystemProvider('editors-in-use', {
      createDirectory() {},
      delete() {},
      onDidChangeFile: emitter.event,
      readDirectory: () => [],
      readFile: () => Buffer.from('content'),
      rename() {},
      stat: () => ({ ctime: 0, mtime: 0, size: 7, type: vscode.FileType.File }),
      watch: () => ({ dispose() {} }),
      writeFile() {},
    })
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse('editors-in-use:/file.txt'))
    await vscode.window.showTextDocument(document, { preserveFocus: true, preview: false })
    return [registration, emitter]
  },
  notebook: async () => {
    const registration = vscode.workspace.registerNotebookSerializer(
      'editors-in-use-notebook',
      {
        deserializeNotebook: () => new vscode.NotebookData([new vscode.NotebookCellData(vscode.NotebookCellKind.Code, '1', 'plaintext')]),
        serializeNotebook: () => Buffer.from(''),
      },
      { transientOutputs: true },
    )
    const controller = vscode.notebooks.createNotebookController('editors-in-use', 'editors-in-use-notebook', 'Editors In Use')
    const statusBar = vscode.notebooks.registerNotebookCellStatusBarItemProvider('editors-in-use-notebook', {
      provideCellStatusBarItems: () => [new vscode.NotebookCellStatusBarItem('in use', vscode.NotebookCellStatusBarAlignment.Left)],
    })
    controller.executeHandler = (cells) => {
      for (const cell of cells) {
        const execution = controller.createNotebookCellExecution(cell)
        execution.start(Date.now())
        void execution.replaceOutput(new vscode.NotebookCellOutput([vscode.NotebookCellOutputItem.text('output')]))
      }
    }
    const document = await vscode.workspace.openNotebookDocument(file('file.in-use-notebook'))
    await vscode.window.showNotebookDocument(document, { preserveFocus: true, preview: false })
    void vscode.commands.executeCommand('notebook.execute', document.uri)
    return [registration, controller, statusBar]
  },
  sourceControl: () => {
    const sourceControl = vscode.scm.createSourceControl('editors-in-use', 'Editors In Use', vscode.workspace.workspaceFolders[0].uri)
    const group = sourceControl.createResourceGroup('changes', 'Changes')
    group.resourceStates = [{ resourceUri: file('file.in-use-custom') }]
    sourceControl.quickDiffProvider = { provideOriginalResource: () => undefined }
    return sourceControl
  },
  terminal: () => {
    const writer = new vscode.EventEmitter()
    const terminal = vscode.window.createTerminal({
      name: 'Editors In Use',
      pty: { close() {}, onDidWrite: writer.event, open: () => writer.fire('in use') },
    })
    terminal.show(true)
    const links = vscode.window.registerTerminalLinkProvider({ handleTerminalLink() {}, provideTerminalLinks: () => [] })
    return [writer, links]
  },
  webviewView: async () => {
    const registration = vscode.window.registerWebviewViewProvider('editorsInUse.webview', {
      resolveWebviewView: (view) => {
        view.webview.html = '<h1>view in use</h1>'
        view.badge = { tooltip: 'in use', value: 1 }
      },
    })
    await vscode.commands.executeCommand('editorsInUse.webview.focus', { preserveFocus: true })
    return registration
  },
  // the inputs are hidden by the next command, but the extension never disposes them
  quickInput: () => {
    const quickPick = vscode.window.createQuickPick()
    quickPick.items = [{ label: 'in use' }]
    quickPick.show()
    void vscode.window.showInputBox({ prompt: 'in use' })
    void vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'In Use' }, never)
    return []
  },
}

let count = 0

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('editors-in-use.start', async () => {
      count++
      const failed = []
      for (const [name, step] of Object.entries(steps)) {
        try {
          context.subscriptions.push(...[await step()].flat())
        } catch (error) {
          failed.push(name)
          console.error(`features-in-use failed: ${name}: ${error}`)
        }
      }
      if (failed.length > 0) {
        vscode.window.showErrorMessage(`Editors In Use: failed ${failed.join(', ')}`)
        return
      }
      vscode.window.showInformationMessage(count === 1 ? 'Editors In Use: started in new host' : 'Editors In Use: started in same host')
    }),
  )
}
