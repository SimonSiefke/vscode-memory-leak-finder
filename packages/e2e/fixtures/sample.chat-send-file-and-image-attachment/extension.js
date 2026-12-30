const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

exports.activate = async (context) => {
  let answered = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-attachments.participant', async (_request, _context, stream) => {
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
        capabilities: { toolCalling: true, imageInput: true },
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  await vscode.workspace.fs.writeFile(inWorkspace('image.png'), Buffer.from(image, 'base64'))
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-attachments.run', async () => {
      answered = Promise.withResolvers()
      // the first chat of the window can be of another type, which needs an account
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await sleep(500)
      await vscode.commands.executeCommand('workbench.action.chat.attachFile', inWorkspace('file.js'))
      await vscode.commands.executeCommand('workbench.action.chat.attachFile', inWorkspace('image.png'))
      await sleep(500)
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'explain the files' })
      await answered.promise
      await sleep(1000)
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await sleep(500)
      void vscode.window.showInformationMessage('Chat Attachments: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Attachments: ready')
}
