const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const run = async (id, ms = 300, ...args) => {
  void Promise.resolve(vscode.commands.executeCommand(id, ...args)).catch(() => {})
  await sleep(ms)
}

// a question that is sent too early goes to the first chat of the window, which can be of another type and needs an account
const newChat = async () => {
  await Promise.race([vscode.commands.executeCommand('workbench.action.chat.newLocalChat'), sleep(15_000)])
  await sleep(600)
}

const results = {
  text: () => new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart('text result')]),
  image: () => new vscode.LanguageModelToolResult([vscode.LanguageModelDataPart.image(Buffer.from(image, 'base64'), 'image/png')]),
  files: () => {
    const result = new vscode.ExtendedLanguageModelToolResult([new vscode.LanguageModelTextPart('files')])
    result.toolResultMessage = 'Found files'
    result.toolResultDetails = [inWorkspace('file.js')]
    return result
  },
  error: () => {
    throw new Error('the tool failed')
  },
}

const registerTool = (kind) =>
  vscode.lm.registerTool(`chat_tools_${kind}`, {
    prepareInvocation: () => ({
      invocationMessage: `Running ${kind}`,
      confirmationMessages: { title: `Run ${kind}?`, message: new vscode.MarkdownString('Runs a **tool**\n\n```js\nconst a = 1\n```') },
    }),
    invoke: async () => results[kind](),
  })

exports.activate = async (context) => {
  const failed = new Set()
  let answered = Promise.withResolvers()
  const callTool = async (request, token, kind, command) => {
    const result = Promise.resolve(
      vscode.lm.invokeTool(`chat_tools_${kind}`, { input: { value: kind }, toolInvocationToken: request.toolInvocationToken }, token),
    ).then(
      () => 'done',
      (error) => error.message,
    )
    await sleep(700)
    await run(command, 0)
    const value = await Promise.race([result, sleep(5000).then(() => 'timeout')])
    if (value === 'timeout') {
      failed.add(`${kind} ${command}: timeout`)
    }
  }
  const answers = {
    tools: async (request, stream, token) => {
      for (const kind of Object.keys(results)) {
        await callTool(request, token, kind, 'workbench.action.chat.acceptTool')
      }
      await callTool(request, token, 'text', 'workbench.action.chat.skipTool')
      stream.markdown('tools done')
    },
    parts: async (_request, stream) => {
      stream.workspaceEdit([{ newResource: inWorkspace('new.js') }])
      stream.markdown('\n\n```html\n<b>html</b>\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n$$a^2$$\n\n')
      // no stream.confirmation here: a chat with an unanswered question stays open on purpose
    },
    error: async (_request, stream) => {
      stream.markdown('before the error')
      return { errorDetails: { message: 'The request failed', confirmationButtons: [{ data: 1, label: 'Retry' }] } }
    },
  }
  const participant = vscode.chat.createChatParticipant('chat-tools.participant', async (request, _context, stream, token) => {
    try {
      return await answers[request.prompt.trim()]?.(request, stream, token)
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
    ...Object.keys(results).map(registerTool),
    vscode.commands.registerCommand('chat-tools.run', async () => {
      for (const query of Object.keys(answers)) {
        await newChat()
        answered = Promise.withResolvers()
        await run('workbench.action.chat.open', 0, { query })
        const result = await Promise.race([answered.promise, sleep(40_000).then(() => 'timeout')])
        if (result === 'timeout') {
          failed.add(`${query}: no answer`)
        }
        await sleep(1200)
        await run('workbench.action.chat.markHelpful')
      }
      await newChat()
      if (failed.size > 0) {
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode([...failed].join('\n')))
      }
      void vscode.window.showInformationMessage(failed.size > 0 ? 'Chat Tools: failed' : 'Chat Tools: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat Tools: ready')
}
