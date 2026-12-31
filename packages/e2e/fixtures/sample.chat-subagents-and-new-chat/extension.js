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

exports.activate = async (context) => {
  const failed = new Set()
  let answered = Promise.withResolvers()
  let subagents = 0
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
    agents: async (call, stream) => {
      await Promise.all([
        call('runSubagent', { prompt: 'usages', description: 'Find the usages' }),
        call('runSubagent', { prompt: 'usages', description: 'Find more usages' }),
      ])
      stream.markdown('agents done')
    },
    // the question of the subagents
    usages: async (call, stream) => {
      const uri = inWorkspace('file.js').toString()
      await call('vscode_listCodeUsages', { symbol: 'value', uri, lineContent: 'const value = 1' })
      subagents++
      stream.markdown('usages done')
    },
  }
  const participant = vscode.chat.createChatParticipant('chat-subagents.participant', async (request, _context, stream, token) => {
    try {
      await answers[request.prompt.trim()]?.((name, input) => callTool(request, token, name, input), stream)
    } catch (error) {
      failed.add(`${request.prompt}: ${error.message}`)
    } finally {
      if (!request.subAgentInvocationId) {
        answered.resolve()
      }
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
    vscode.commands.registerCommand('chat-subagents.run', async () => {
      await vscode.window.showTextDocument(inWorkspace('file.js'))
      subagents = 0
      for (const query of ['agents']) {
        await newChat()
        answered = Promise.withResolvers()
        await run('workbench.action.chat.open', 0, { query })
        const result = await Promise.race([answered.promise, sleep(60_000).then(() => 'timeout')])
        if (result === 'timeout') {
          failed.add(`${query}: no answer`)
        }
        await sleep(1200)
        if (subagents !== 2) {
          failed.add(`${subagents} subagents`)
        }
      }
      await newChat()
      await run('workbench.action.closeAllEditors', 500)
      if (failed.size > 0) {
        const names = vscode.lm.tools.map((tool) => tool.name).join(' ')
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode([...failed, names].join('\n')))
      }
      void vscode.window.showInformationMessage(failed.size > 0 ? 'Chat Subagents: failed' : 'Chat Subagents: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Subagents: ready')
}
