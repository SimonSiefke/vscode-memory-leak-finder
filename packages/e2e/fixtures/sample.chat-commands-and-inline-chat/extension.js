const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let current = ''
let answered = Promise.withResolvers()
let count = 0

// some commands only finish later, for example when a dialog is closed
const start = async (id, ms = 400, ...args) => {
  current = id
  Promise.resolve(vscode.commands.executeCommand(id, ...args)).catch(() => {})
  await sleep(ms)
}

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const waitForAnswer = async (action) => {
  answered = Promise.withResolvers()
  await action()
  await answered.promise
  await sleep(800)
}

const ask = (query) => waitForAnswer(() => start('workbench.action.chat.open', 0, { query }))

const newChat = () => start('workbench.action.chat.newLocalChat', 600)

const steps = {
  checkpoints: async () => {
    await newChat()
    await vscode.window.showTextDocument(inWorkspace('file.js'))
    await ask('edit one')
    await ask('edit two')
    await start('workbench.action.chat.undoEdit', 800)
    await start('workbench.action.chat.redoEdit', 800)
    const before = vscode.window.activeTextEditor.document.getText()
    await start('workbench.action.chat.restoreLastCheckpoint', 1500)
    if (vscode.window.activeTextEditor.document.getText() === before) {
      throw new Error('checkpoint was not restored')
    }
    await start('chatEditing.acceptAllFiles')
    await newChat()
  },
  answers: async () => {
    await ask('code')
    await start('workbench.action.chat.focusInput')
    await start('workbench.action.chat.nextCodeBlock')
    await start('workbench.action.chat.insertIntoNewFile')
    await start('workbench.action.closeActiveEditor')
    await start('workbench.action.chat.copyAll')
  },
  move: async () => {
    await start('workbench.action.chat.focusInput')
    await start('workbench.action.chat.openInEditor', 1000)
    await start('workbench.action.chat.openInSidebar', 1000)
    await start('workbench.action.closeAllEditors')
    await newChat()
  },
  quickChat: async () => {
    await start('workbench.action.quickchat.toggle', 800, { query: 'quick' })
    await start('workbench.action.quickchat.close')
  },
  inlineChat: async () => {
    await vscode.window.showTextDocument(inWorkspace('file.js'))
    await start('inlineChat.start', 800)
    await start('inlineChat.dismissEditorAffordance')
    await start('workbench.action.focusActiveEditorGroup')
    await start('workbench.action.closeAllEditors')
  },
  terminalChat: async () => {
    await start('workbench.action.terminal.new', 1500)
    await start('workbench.action.terminal.chat.start', 1000)
    await start('workbench.action.terminal.chat.close')
    await start('workbench.action.terminal.killAll', 800)
    await start('workbench.action.closePanel')
  },
  end: async () => {
    await start('workbench.action.files.saveAll')
    await start('workbench.action.closeAllEditors')
    await newChat()
  },
}

exports.activate = (context) => {
  const participant = vscode.chat.createChatParticipant('chat-edits.participant', async (request, _context, stream) => {
    count++
    if (request.prompt.includes('edit')) {
      const file = inWorkspace('file.js')
      stream.textEdit(file, [vscode.TextEdit.replace(new vscode.Range(0, 0, 0, 1000), `const a = ${count}`)])
      stream.textEdit(file, true)
      stream.markdown('done')
    } else {
      stream.markdown('```js\nconst a = 1\n```\n')
    }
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
        capabilities: { toolCalling: true },
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-edits.run', async () => {
      const failed = []
      // otherwise going back to a checkpoint waits for an answer in a system dialog
      const settings = vscode.workspace.getConfiguration('chat.editing')
      if (settings.get('confirmEditRequestRemoval')) {
        await settings.update('confirmEditRequestRemoval', false, vscode.ConfigurationTarget.Global)
      }
      for (const [name, step] of Object.entries(steps)) {
        const timeout = sleep(20_000).then(() => {
          throw new Error('timeout')
        })
        try {
          await Promise.race([step(), timeout])
        } catch (error) {
          failed.push(`${name} after ${current}: ${error.message}`)
        }
        timeout.catch(() => {})
      }
      if (failed.length > 0) {
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode(failed.join('\n')))
      }
      void vscode.window.showInformationMessage(failed.length > 0 ? 'Chat Edits: failed' : 'Chat Edits: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Edits: ready')
}
