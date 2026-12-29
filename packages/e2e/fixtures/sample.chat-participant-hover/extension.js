const vscode = require('vscode')

exports.activate = (context) => {
  const handler = async (_request, _context, stream) => {
    stream.markdown('done')
  }
  const defaultParticipant = vscode.chat.createChatParticipant('chat-participant-hover.default', handler)
  const helper = vscode.chat.createChatParticipant('chat-participant-hover.helper', handler)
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
    defaultParticipant,
    helper,
    vscode.commands.registerCommand('chat-participant-hover.run', async () => {
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: '@helper hello' })
    }),
  )
}
