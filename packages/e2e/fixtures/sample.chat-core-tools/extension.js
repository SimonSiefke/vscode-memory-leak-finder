const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const run = async (id, ms = 300, ...args) => {
  void Promise.resolve(vscode.commands.executeCommand(id, ...args)).catch(() => {})
  await sleep(ms)
}

// a question that is sent too early goes to the first chat of the window, which can be of another type and needs an account
const newChat = async () => {
  await Promise.race([vscode.commands.executeCommand('workbench.action.chat.newLocalChat'), sleep(15_000)])
  await sleep(600)
}

const todo = (first, second) => ({
  todoList: [
    { id: 1, title: 'First step', status: first },
    { id: 2, title: 'Second step', status: second },
  ],
})

const terminal = (command, mode) => ({ command, mode, explanation: 'Print a number', goal: 'Print a number', timeout: 5000 })

exports.activate = async (context) => {
  const failed = new Set()
  let answered = Promise.withResolvers()
  const callTool = async (request, token, name, input) => {
    let isDone = false
    const result = Promise.resolve(vscode.lm.invokeTool(name, { input, toolInvocationToken: request.toolInvocationToken }, token)).then(
      (value) => value.content.map((part) => part.value ?? '').join(' '),
      (error) => {
        failed.add(`${name}: ${error.message}`)
        return ''
      },
    )
    void result.then(() => {
      isDone = true
    })
    // some tools ask first
    for (let i = 0; i < 40 && !isDone; i++) {
      await sleep(400)
      if (!isDone) {
        await run('workbench.action.chat.acceptTool', 100)
      }
    }
    if (!isDone) {
      failed.add(`${name}: timeout`)
      return ''
    }
    return result
  }
  const answers = {
    todos: async (call, stream) => {
      await call('manage_todo_list', todo('in-progress', 'not-started'))
      await call('manage_todo_list', todo('completed', 'completed'))
      stream.markdown('todos done')
    },
    usages: async (call, stream) => {
      const file = inWorkspace('file.js').toString()
      await call('vscode_listCodeUsages', { symbol: 'value', uri: file, lineContent: 'const value = 1' })
      await call('vscode_renameSymbol', { symbol: 'value', newName: 'value2', uri: file, lineContent: 'const value = 1' })
      await call('vscode_renameSymbol', { symbol: 'value2', newName: 'value', uri: file, lineContent: 'const value2 = 1' })
      stream.markdown('usages done')
    },
    terminal: async (call, stream) => {
      await call('run_in_terminal', terminal('echo 1', 'sync'))
      const output = await call('run_in_terminal', terminal('sleep 100', 'async'))
      const id = /[0-9a-f]{8}-[0-9a-f-]{27}/i.exec(output)?.[0]
      if (id) {
        await call('get_terminal_output', { id })
        await call('kill_terminal', { id })
      } else {
        failed.add(`no terminal id in ${output}`)
      }
      stream.markdown('terminal done')
    },
  }
  const participant = vscode.chat.createChatParticipant('chat-core-tools.participant', async (request, _context, stream, token) => {
    try {
      await answers[request.prompt.trim()]?.((name, input) => callTool(request, token, name, input), stream)
    } catch (error) {
      failed.add(`${request.prompt}: ${error.message}`)
    } finally {
      answered.resolve()
    }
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
        capabilities: { toolCalling: true, imageInput: true },
      },
    ],
    provideLanguageModelChatResponse: async () => undefined,
    provideTokenCount: async () => 1,
  })
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-core-tools.run', async () => {
      await vscode.window.showTextDocument(inWorkspace('file.js'))
      for (const query of Object.keys(answers)) {
        await newChat()
        answered = Promise.withResolvers()
        await run('workbench.action.chat.open', 0, { query })
        const result = await Promise.race([answered.promise, sleep(60_000).then(() => 'timeout')])
        if (result === 'timeout') {
          failed.add(`${query}: no answer`)
        }
        await sleep(1200)
        // open changes would keep the chat
        await run('chatEditing.acceptAllFiles')
      }
      await newChat()
      await run('workbench.action.terminal.killAll', 1000)
      await run('workbench.action.files.saveAll', 500)
      await run('workbench.action.closeAllEditors', 500)
      if (failed.size > 0) {
        const names = vscode.lm.tools.map((tool) => tool.name).join(' ')
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode([...failed, names].join('\n')))
      }
      void vscode.window.showInformationMessage(failed.size > 0 ? 'Chat Core Tools: failed' : 'Chat Core Tools: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Core Tools: ready')
}
