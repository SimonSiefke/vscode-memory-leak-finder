const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

// commands that have not returned yet
const pending = new Set()

const run = async (id, ms = 300, ...args) => {
  const entry = `${id} ${JSON.stringify(args)}`
  const item = { entry }
  pending.add(item)
  void Promise.resolve(vscode.commands.executeCommand(id, ...args))
    .catch(() => {})
    .finally(() => pending.delete(item))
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
  // the user closes the question without an answer
  const cancelTool = async (request, name, input) => {
    const source = new vscode.CancellationTokenSource()
    let error
    const result = Promise.resolve(
      vscode.lm.invokeTool(name, { input, toolInvocationToken: request.toolInvocationToken }, source.token),
    ).catch((value) => {
      error = value
    })
    await sleep(1500)
    if (error) {
      failed.add(`${name}: ${error.message}`)
    }
    source.cancel()
    if ((await Promise.race([result.then(() => 'done'), sleep(8000).then(() => 'timeout')])) === 'timeout') {
      failed.add(`${name}: not canceled`)
    }
    source.dispose()
  }
  const answers = {
    questions: async (call, stream, request) => {
      await cancelTool(request, 'vscode_askQuestions', {
        questions: [
          { header: 'color', question: 'Which color?', options: [{ label: 'red' }, { label: 'blue', recommended: true }] },
          { header: 'name', question: 'Which name?' },
        ],
      })
      await cancelTool(request, 'vscode_reviewPlan', {
        title: 'Plan',
        content: '# Plan\n\n1. First step\n2. Second step\n',
        actions: [{ label: 'Start' }],
        canProvideFeedback: true,
      })
      stream.markdown('questions done')
    },
    tasks: async (call, stream) => {
      const workspaceFolder = vscode.workspace.workspaceFolders[0].uri.fsPath
      await Promise.resolve(vscode.workspace.fs.delete(inWorkspace('.vscode/tasks.json'))).catch(() => {})
      await sleep(500)
      await call('create_and_run_task', { workspaceFolder, task: { label: 'print', type: 'shell', command: 'echo 1', problemMatcher: [] } })
      await call('run_task', { id: 'shell: print', workspaceFolder })
      await call('get_task_output', { id: 'shell: print', workspaceFolder })
      stream.markdown('tasks done')
    },
    browser: async (call, stream) => {
      const output = await call('open_browser_page', { url: inWorkspace('page.html').toString(), forceNew: true })
      const pageId = /[0-9a-f]{8}-[0-9a-f-]{27}/i.exec(output)?.[0]
      if (pageId) {
        await call('read_page', { pageId })
        await call('click_element', { pageId, selector: 'button', element: 'button' })
        await call('type_in_page', { pageId, selector: 'input', element: 'input', text: 'abc' })
        await call('hover_element', { pageId, selector: 'button', element: 'button' })
        await call('screenshot_page', { pageId })
        await call('navigate_page', { pageId, type: 'reload' })
      } else {
        failed.add(`no page id in ${output}`)
      }
      stream.markdown('browser done')
    },
  }
  const participant = vscode.chat.createChatParticipant('chat-more-tools.participant', async (request, _context, stream, token) => {
    try {
      await answers[request.prompt.trim()]?.((name, input) => callTool(request, token, name, input), stream, request)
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
    vscode.commands.registerCommand('chat-more-tools.run', async () => {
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
      await vscode.workspace.fs.writeFile(
        inWorkspace('pending.txt'),
        new TextEncoder().encode([...pending].map((item) => item.entry).join('\n')),
      )
      void vscode.window.showInformationMessage(failed.size > 0 ? 'Chat More Tools: failed' : 'Chat More Tools: complete')
    }),
  )
  void vscode.window.showInformationMessage('Chat More Tools: ready')
}
