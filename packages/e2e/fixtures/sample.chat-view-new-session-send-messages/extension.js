const vscode = require('vscode')

const type = 'view-agent'

exports.activate = (context) => {
  let created = 0
  let answered = 0
  const handler = async (_request, chatContext, stream) => {
    stream.markdown('done')
    answered++
    void vscode.window.showInformationMessage(`Chat View New Session: answered ${answered} with history ${chatContext.history.length}`)
  }
  const participant = vscode.chat.createChatParticipant(type, handler)
  const controller = vscode.chat.createChatSessionItemController(type, async () => {})
  // the first message of a new chat creates the session
  controller.newChatSessionItemHandler = async () => {
    created++
    return controller.createChatSessionItem(vscode.Uri.from({ scheme: type, path: `/session-${created}` }), `Session ${created}`)
  }
  context.subscriptions.push(
    participant,
    controller,
    vscode.commands.registerCommand('chat-view-new-session.open', () =>
      vscode.commands.executeCommand(`workbench.action.chat.openNewSessionSidebar.${type}`),
    ),
    vscode.chat.registerChatSessionContentProvider(
      type,
      { provideChatSessionContent: () => ({ history: [], requestHandler: handler }) },
      participant,
    ),
    // a request needs a default model
    vscode.lm.registerLanguageModelChatProvider('copilot', {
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
    }),
  )
  // sessions can only be opened when the content provider is registered
  const item = vscode.window.createStatusBarItem('ready', vscode.StatusBarAlignment.Left)
  item.text = 'chat ready'
  item.show()
  context.subscriptions.push(item)
}
