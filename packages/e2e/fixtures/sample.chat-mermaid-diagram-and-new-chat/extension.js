const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const step = async (name, promise) => {
  const { promise: timedOut, reject } = Promise.withResolvers()
  const timeout = setTimeout(() => reject(new Error(`${name} timed out`)), 20_000)
  try {
    await Promise.race([promise, timedOut])
  } finally {
    clearTimeout(timeout)
  }
}

const diagram = '```mermaid\ngraph TD\n  A[Edit] --> B[Build]\n  B --> C[Test]\n```\n'

exports.activate = (context) => {
  let answered = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-mermaid-diagram.participant', async (_request, _context, stream) => {
    stream.markdown(diagram)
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
    vscode.commands.registerCommand('chat-mermaid-diagram.run', async () => {
      answered = Promise.withResolvers()
      try {
        await step('first new chat', vscode.commands.executeCommand('workbench.action.chat.newLocalChat'))
        void vscode.commands.executeCommand('workbench.action.chat.open', { query: 'hello' })
        await step('answer', answered.promise)
        // the built-in extension draws the diagram in a webview
        await sleep(1500)
        await step('second new chat', vscode.commands.executeCommand('workbench.action.chat.newLocalChat'))
        await sleep(200)
      } catch (error) {
        void vscode.window.showErrorMessage(`Chat Mermaid Diagram: failed: ${error.message}`)
        return
      }
      void vscode.window.showInformationMessage('Chat Mermaid Diagram: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Mermaid Diagram: ready')
}
