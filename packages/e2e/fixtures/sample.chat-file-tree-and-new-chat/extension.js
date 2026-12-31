const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  let answered = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-file-tree.participant', async (_request, _context, stream) => {
    stream.markdown('The new project has these files:\n\n')
    stream.filetree(
      [{ name: 'src', children: [{ name: 'index.js' }, { name: 'util.js' }] }, { name: 'package.json' }],
      vscode.workspace.workspaceFolders[0].uri,
    )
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
        capabilities: {},
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-file-tree.run', async () => {
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      answered = Promise.withResolvers()
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'hello' })
      await answered.promise
      await sleep(500)
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await sleep(100)
      void vscode.window.showInformationMessage('Chat File Tree: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat File Tree: ready')
}
