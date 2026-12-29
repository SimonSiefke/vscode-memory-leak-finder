const vscode = require('vscode')

exports.activate = (context) => {
  const participant = vscode.chat.createChatParticipant('chat-new-local-chat.participant', async () => {})
  // local chat needs a default model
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
    vscode.commands.registerCommand('chat-new-local-chat.run', async () => {
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      void vscode.window.showInformationMessage('New Local Chat: complete')
    }),
  )
}
