const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const quickInputs = [
  'workbench.action.chat.attachContext',
  'workbench.action.chat.configureTools',
  'workbench.action.chat.configure.customagents',
  'workbench.action.chat.configure.hooks',
  'workbench.action.chat.configure.instructions',
  'workbench.action.chat.configure.prompts',
  'workbench.action.chat.configure.skills',
  'workbench.action.chat.pickAgentSession',
]

const menus = [
  'workbench.action.chat.openModePicker',
  'workbench.action.chat.openModelPicker',
  'workbench.action.chat.openPermissionPicker',
  'workbench.action.chat.openSessionTargetPicker',
]

exports.activate = (context) => {
  const failed = new Set()
  const participant = vscode.chat.createChatParticipant('chat-pickers.participant', async (_request, _context, stream) => {
    stream.markdown('Hello')
  })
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
        capabilities: { toolCalling: true },
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  // some commands only finish when their picker is closed
  const start = async (id, ms = 250) => {
    Promise.resolve(vscode.commands.executeCommand(id)).catch((error) => {
      failed.add(`${id}: ${error.message}`)
    })
    await sleep(ms)
  }
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-pickers.run', async () => {
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await vscode.commands.executeCommand('workbench.action.chat.focusInput')
      for (const id of quickInputs) {
        await start(id)
        await start('workbench.action.closeQuickOpen', 100)
      }
      for (const id of menus) {
        await vscode.commands.executeCommand('workbench.action.chat.focusInput')
        await start(id)
        await start('hideCodeActionWidget', 100)
      }
      await start('workbench.action.quickchat.toggle', 400)
      await start('workbench.action.quickchat.close', 200)
      await start('workbench.action.openChatToSide', 500)
      await vscode.commands.executeCommand('workbench.action.closeAllEditors')
      await start('workbench.action.chat.toggle', 200)
      await start('workbench.action.chat.open', 300)
      if (failed.size) {
        const report = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'failed.txt')
        await vscode.workspace.fs.writeFile(report, new TextEncoder().encode([...failed].join('\n')))
      }
      void vscode.window.showInformationMessage(failed.size ? `Chat Pickers: failed ${[...failed].join(', ')}` : 'Chat Pickers: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Pickers: ready')
}
