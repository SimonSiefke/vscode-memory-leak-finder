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

const openFile = async () => {
  const editor = await vscode.window.showTextDocument(inWorkspace('file.js'))
  editor.selection = new vscode.Selection(0, 0, 0, 5)
  return editor
}

const steps = {
  editorActions: async () => {
    await newChat()
    await openFile()
    await ask('edit one')
    await start('workbench.action.focusActiveEditorGroup')
    await start('chatEditor.action.toggleDiff', 800)
    await start('chatEditor.action.toggleDiff', 800)
    await start('chatEditing.toggleExplanationWidget', 800)
    await start('chatEditor.action.accept')
    await ask('edit two')
    await start('chatEditing.viewChanges', 1500)
    await start('workbench.action.closeActiveEditor')
    await start('chatEditing.viewPreviousEdits', 1000)
    await start('workbench.action.closeActiveEditor')
    await start('chatEditing.acceptAllFiles')
    await newChat()
  },
  attach: async () => {
    await openFile()
    await start('workbench.action.chat.attachFile', 600, inWorkspace('file.js'))
    await openFile()
    await start('workbench.action.chat.attachSelection', 600)
    await start('workbench.action.chat.attachPinnedEditors', 600)
    await ask('code')
    await newChat()
  },
  sessionEditor: async () => {
    await start('workbench.action.chat.openNewSessionEditor', 1500)
    await start('workbench.action.closeAllEditors', 800)
  },
  inlineChatKeep: async () => {
    await openFile()
    await waitForAnswer(() => start('inlineChat.start', 0, { message: 'edit', autoSend: true }))
    await start('inlineChat2.keep', 600)
    await start('workbench.action.files.save')
  },
  inlineChatUndo: async () => {
    await openFile()
    await waitForAnswer(() => start('inlineChat.start', 0, { message: 'edit', autoSend: true }))
    await start('inlineChat2.close', 600)
    await start('workbench.action.files.save')
    await start('workbench.action.closeAllEditors')
  },
  notebookInlineChat: async () => {
    const uri = inWorkspace('notebook.ipynb')
    await vscode.window.showNotebookDocument(await vscode.workspace.openNotebookDocument(uri))
    await sleep(1000)
    await start('notebook.focusTop')
    await start('notebook.cell.edit')
    await start('inlineChat.start', 1000)
    await start('inlineChat2.close')
    await start('workbench.action.closeAllEditors')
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
