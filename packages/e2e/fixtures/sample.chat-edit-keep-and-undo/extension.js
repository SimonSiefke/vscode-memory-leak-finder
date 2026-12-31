const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)
  const file = inWorkspace('file.js')
  const created = inWorkspace('created.js')
  const notebook = inWorkspace('notebook.ipynb')
  const failed = new Set()
  let answered = Promise.withResolvers()
  let count = 0
  const participant = vscode.chat.createChatParticipant('chat-edits.participant', async (request, _context, stream) => {
    count++
    try {
      if (request.prompt.includes('notebook')) {
        const cell = new vscode.NotebookCellData(vscode.NotebookCellKind.Code, `print(${count})`, 'python')
        stream.notebookEdit(notebook, vscode.NotebookEdit.replaceCells(new vscode.NotebookRange(0, 1), [cell]))
        stream.notebookEdit(notebook, true)
      } else {
        const uri = request.prompt.includes('create') ? created : file
        stream.textEdit(uri, [vscode.TextEdit.replace(new vscode.Range(0, 0, 0, 1000), `const a = ${count}`)])
        stream.textEdit(uri, true)
      }
      stream.markdown('done')
    } catch (error) {
      failed.add(`answer: ${error.message}`)
    }
    answered.resolve()
  })
  // a request needs a default model
  const modelProvider = vscode.lm.registerLanguageModelChatProvider('copilot', {
    provideLanguageModelChatInformation: async () => [
      {
        id: 'test-model',
        name: 'test-model',
        family: 'test',
        version: '1.0.0',
        maxInputTokens: 100,
        maxOutputTokens: 100,
        isDefault: true,
        isUserSelectable: true,
        capabilities: { toolCalling: true },
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  const ask = async (query) => {
    answered = Promise.withResolvers()
    void vscode.commands.executeCommand('workbench.action.chat.open', { query })
    await answered.promise
    await sleep(800)
  }
  // some commands only finish later, for example when a dialog is closed
  const start = async (id, ms = 300) => {
    Promise.resolve(vscode.commands.executeCommand(id)).catch((error) => {
      failed.add(`${id}: ${error.message}`)
    })
    await sleep(ms)
  }
  const isChanged = () =>
    vscode.workspace.textDocuments
      .find((document) => document.uri.path === file.path)
      ?.getText()
      .includes(`const a = ${count}`)
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-edits.run', async () => {
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await vscode.window.showTextDocument(file)
      await ask('edit')
      if (!isChanged()) {
        failed.add('the edit was not applied')
      }
      await start('chatEditor.action.toggleDiff')
      await start('chatEditor.action.toggleDiff')
      await start('chatEditing.viewChanges', 600)
      await start('workbench.action.closeActiveEditor')
      await start('chatEditing.acceptAllFiles')
      await vscode.window.showTextDocument(file)
      await ask('edit')
      await vscode.window.showTextDocument(file)
      await start('chatEditor.action.reject')
      if (isChanged()) {
        failed.add('the edit was not undone')
      }
      await ask('create')
      await start('chatEditing.acceptAllFiles')
      await vscode.window.showNotebookDocument(await vscode.workspace.openNotebookDocument(notebook))
      await ask('notebook')
      await start('chatEditing.acceptAllFiles')
      await vscode.commands.executeCommand('workbench.action.files.saveAll')
      await vscode.commands.executeCommand('workbench.action.closeAllEditors')
      await vscode.workspace.fs.delete(created).then(undefined, (error) => failed.add(`delete: ${error.message}`))
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await sleep(300)
      if (failed.size) {
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode([...failed].join('\n')))
      }
      void vscode.window.showInformationMessage(failed.size ? 'Chat Edits: failed' : 'Chat Edits: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Edits: ready')
}
