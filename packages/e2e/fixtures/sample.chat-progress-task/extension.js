const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  let handled = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-progress-task.participant', async (_request, _context, stream) => {
    // the task finishes without a result, so the progress message stays as it is
    stream.progress('Working', async () => {
      await sleep(10)
    })
    await sleep(100)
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
    vscode.commands.registerCommand('chat-progress-task.run', async () => {
      handled = Promise.withResolvers()
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'hello' })
      await handled.promise
      await sleep(100)
      void vscode.window.showInformationMessage('Chat Progress Task: complete')
    }),
  )
}
