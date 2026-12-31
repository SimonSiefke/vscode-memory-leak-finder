const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

exports.activate = (context) => {
  let started = Promise.withResolvers()
  let cancelled = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-output-renders.participant', async (_request, _context, stream) => {
    stream.markdown('```slow-diagram\na -> b\n```\n')
  })
  // rendering takes longer than the chat is shown, and stops when it is cancelled
  const renderer = vscode.chat.registerChatOutputRenderer('chatOutputRenders.diagram', {
    renderChatOutput: (_data, _webview, _context, token) =>
      new Promise((_resolve, reject) => {
        token.onCancellationRequested(() => {
          reject(new vscode.CancellationError())
          cancelled.resolve()
        })
        started.resolve()
      }),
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
    renderer,
    vscode.commands.registerCommand('chat-output-renders.run', async () => {
      started = Promise.withResolvers()
      cancelled = Promise.withResolvers()
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'hello' })
      await started.promise
      await sleep(100)
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await cancelled.promise
      await sleep(100)
      void vscode.window.showInformationMessage('Chat Output Renders: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Output Renders: ready')
}
