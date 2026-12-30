const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  const notebook = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'notebook.ipynb')
  let answered = Promise.withResolvers()
  let count = 0
  const participant = vscode.chat.createChatParticipant('chat-edits.participant', async (_request, _context, stream) => {
    count++
    const cell = new vscode.NotebookCellData(vscode.NotebookCellKind.Code, `print(${count})`, 'python')
    stream.notebookEdit(notebook, vscode.NotebookEdit.replaceCells(new vscode.NotebookRange(0, 1), [cell]))
    stream.notebookEdit(notebook, true)
    stream.markdown('done')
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
  const isChanged = () => vscode.window.activeNotebookEditor?.notebook.cellAt(0).document.getText() === `print(${count})`
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-edits.run', async () => {
      answered = Promise.withResolvers()
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'edit the notebook' })
      await answered.promise
      await sleep(1000)
      const changed = isChanged()
      await vscode.commands.executeCommand('chatEditing.acceptAllFiles')
      await vscode.commands.executeCommand('workbench.action.files.saveAll')
      await sleep(300)
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await sleep(500)
      void vscode.window.showInformationMessage(changed ? 'Chat Edits: complete' : 'Chat Edits: failed')
    }),
    vscode.commands.registerCommand('chat-edits.open', async () => {
      await vscode.window.showNotebookDocument(await vscode.workspace.openNotebookDocument(notebook))
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await sleep(1000)
      void vscode.window.showInformationMessage('Chat Edits: opened')
    }),
  )
  void vscode.window.showInformationMessage('Chat Edits: ready')
}
