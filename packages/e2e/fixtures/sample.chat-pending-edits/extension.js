const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  let handled = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-pending-edits.participant', async (_request, _context, stream) => {
    const { activeNotebookEditor, activeTextEditor } = vscode.window
    const documents = activeNotebookEditor
      ? activeNotebookEditor.notebook
          .getCells()
          .slice(0, 2)
          .map((cell) => cell.document)
      : [(activeTextEditor || vscode.window.visibleTextEditors[0]).document]
    for (const { uri } of documents) {
      stream.textEdit(uri, [vscode.TextEdit.replace(new vscode.Range(0, 0, 0, 4), 'edited')])
      stream.textEdit(uri, true)
    }
    stream.markdown('done')
    handled.resolve()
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
        capabilities: {},
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-pending-edits.run', async () => {
      handled = Promise.withResolvers()
      // the default chat can belong to an agent that does not use the participant
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'hello' })
      await handled.promise
      await sleep(1000)
      void vscode.window.showInformationMessage('Chat Pending Edits: complete')
    }),
  )
}
