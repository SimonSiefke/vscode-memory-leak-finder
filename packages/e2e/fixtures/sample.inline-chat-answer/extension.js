const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  let handled = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('inline-chat-answer.participant', async (_request, _context, stream) => {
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
    vscode.commands.registerCommand('inline-chat-answer.run', async () => {
      handled = Promise.withResolvers()
      void vscode.commands.executeCommand('vscode.editorChat.start', { message: 'hello', autoSend: true, resolveOnResponse: true })
      await handled.promise
      await sleep(100)
      void vscode.window.showInformationMessage('Inline Chat Answer: complete')
    }),
  )
}
