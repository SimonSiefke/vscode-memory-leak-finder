const vscode = require('vscode')

exports.activate = (context) => {
  const participant = vscode.chat.createChatParticipant('terminal-inline-chat-answer.participant', async (_request, _context, stream) => {
    stream.markdown('```sh\necho test\n```\n')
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
    // without a registered participant and model, the chat request would open the sign in dialog
    vscode.commands.registerCommand('terminal-inline-chat-answer.check', async () => {
      while ((await vscode.lm.selectChatModels({ family: 'test' })).length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      void vscode.window.showInformationMessage('Terminal Inline Chat Answer: ready')
    }),
  )
}
