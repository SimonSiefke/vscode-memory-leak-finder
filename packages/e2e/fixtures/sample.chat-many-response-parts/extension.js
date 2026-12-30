const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const tool = (id, name, options) =>
  Object.assign(new vscode.ChatToolInvocationPart(name, id), { isConfirmed: true, invocationMessage: `Running ${name}`, ...options })

const completeParts = (stream, file) => {
  const text = new vscode.MarkdownString('Hello **world**, see [a link](command:workbench.action.showCommands)')
  text.isTrusted = { enabledCommands: ['workbench.action.showCommands'] }
  const encoder = new TextEncoder()
  const done = { isComplete: true, pastTenseMessage: 'Finished' }
  return {
    progress: () => stream.progress('Working'),
    thinking: () => stream.push(new vscode.ChatResponseThinkingProgressPart('Thinking about it', 'thinking-1')),
    thinkingEnd: () => stream.push(new vscode.ChatResponseThinkingProgressPart('', '')),
    markdown: () => stream.markdown(text),
    table: () => stream.markdown('\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- one\n- two\n\n'),
    codeBlock: () => stream.markdown('\n```js\nconst a = 1\nconsole.log(a)\n```\n'),
    codeBlockUri: () => {
      stream.markdown('\n```js\n')
      stream.codeblockUri(file)
      stream.markdown('const b = 2\n```\n')
    },
    vulnerabilities: () =>
      stream.markdownWithVulnerabilities('\n```js\neval("1")\n```\n', [{ title: 'eval', description: 'do not use eval' }]),
    anchor: () => stream.anchor(new vscode.Location(file, new vscode.Range(0, 0, 0, 4)), 'file'),
    button: () => stream.button({ command: 'workbench.action.showCommands', title: 'Show Commands' }),
    fileTree: () =>
      stream.filetree([{ name: 'src', children: [{ name: 'a.js' }, { name: 'b.js' }] }], vscode.workspace.workspaceFolders[0].uri),
    reference: () => stream.reference(file),
    reference2: () => stream.reference2(file, new vscode.ThemeIcon('file')),
    codeCitation: () => stream.codeCitation(file, 'MIT', 'const a = 1'),
    warning: () => stream.warning('A warning'),
    info: () => stream.info('An info'),
    task: () =>
      stream.progress('A task', async (progress) => {
        progress.report(new vscode.ChatResponseReferencePart(file))
        return 'Task finished'
      }),
    multiDiff: () =>
      stream.push(
        new vscode.ChatResponseMultiDiffPart(
          [{ originalUri: file, modifiedUri: file, goToFileUri: file, added: 1, removed: 1 }],
          'Changes',
          true,
        ),
      ),
    pullRequest: () =>
      stream.push(
        new vscode.ChatResponsePullRequestPart(
          { command: 'workbench.action.showCommands', title: 'Open' },
          'A pull request',
          'Description',
          'author',
          '#1',
        ),
      ),
    terminalTool: () =>
      stream.push(
        tool('tool-terminal', 'terminal', {
          ...done,
          toolSpecificData: {
            commandLine: { original: 'echo 1' },
            language: 'sh',
            output: { text: '1\r\n' },
            state: { exitCode: 0, duration: 5 },
          },
        }),
      ),
    simpleTool: () => stream.push(tool('tool-simple', 'simple', { ...done, toolSpecificData: { input: '{"a": 1}', output: 'result' } })),
    mcpTool: () =>
      stream.push(
        tool('tool-mcp', 'mcp', {
          ...done,
          toolSpecificData: {
            input: '{"a": 1}',
            output: [new vscode.McpToolInvocationContentData(encoder.encode('text result'), 'text/plain')],
          },
        }),
      ),
    todoTool: () =>
      stream.push(
        tool('tool-todo', 'todo', {
          ...done,
          toolSpecificData: {
            todoList: [
              { id: 1, title: 'First', status: 3 },
              { id: 2, title: 'Second', status: 2 },
            ],
          },
        }),
      ),
    resourcesTool: () => stream.push(tool('tool-resources', 'resources', { ...done, toolSpecificData: { values: [file] } })),
    subagentTool: () =>
      stream.push(
        tool('tool-subagent', 'subagent', {
          ...done,
          toolSpecificData: new vscode.ChatSubagentToolInvocationData('Search', 'helper', 'Find it', 'Found it'),
        }),
      ),
    end: () => stream.markdown('\n\nThe end\n'),
  }
}

exports.activate = (context) => {
  const file = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'file.js')
  const failed = new Set()
  let answered = Promise.withResolvers()
  const participant = vscode.chat.createChatParticipant('chat-many-parts.participant', async (request, _context, stream, token) => {
    const add = (name, fn) => {
      try {
        fn()
      } catch (error) {
        failed.add(`${name}: ${error.message}`)
      }
    }
    if (request.prompt.includes('done')) {
      for (const [name, fn] of Object.entries(completeParts(stream, file))) {
        add(name, fn)
        await sleep(60)
      }
      answered.resolve()
      return
    }
    // everything below is still open when the chat is replaced, a confirmation would keep the chat on purpose
    const cancelled = new Promise((resolve) => token.onCancellationRequested(resolve))
    add('runningTask', () => stream.progress('A long task', () => cancelled))
    add('runningTerminal', () =>
      stream.push(tool('open-terminal', 'terminal', { toolSpecificData: { commandLine: { original: 'sleep 100' }, language: 'sh' } })),
    )
    add('streamingTool', () => stream.beginToolInvocation('open-stream', 'stream', { partialInput: { a: 1 } }))
    add('runningTool', () => stream.push(tool('open-simple', 'simple', {})))
    add('questions', () => {
      const questions = [
        new vscode.ChatQuestion('text', vscode.ChatQuestionType.Text, 'Name?'),
        new vscode.ChatQuestion('single', vscode.ChatQuestionType.SingleSelect, 'Which?', {
          options: [
            { id: 'a', label: 'A', value: 1 },
            { id: 'b', label: 'B', value: 2 },
          ],
        }),
      ]
      void Promise.resolve(stream.questionCarousel(questions, true)).catch(() => {})
    })
    answered.resolve()
    await cancelled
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
  const ask = async (query) => {
    await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
    answered = Promise.withResolvers()
    void vscode.commands.executeCommand('workbench.action.chat.open', { query })
    await answered.promise
    await sleep(1000)
    // a chat that is still answering would go on in the background
    await vscode.commands.executeCommand('workbench.action.chat.cancel')
    await sleep(200)
    await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
    await sleep(300)
  }
  context.subscriptions.push(
    modelProvider,
    participant,
    vscode.commands.registerCommand('chat-many-parts.run', async () => {
      await ask('done')
      await ask('open')
      if (failed.size) {
        const report = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'failed.txt')
        await vscode.workspace.fs.writeFile(report, new TextEncoder().encode([...failed].join('\n')))
      }
      void vscode.window.showInformationMessage(
        failed.size ? `Chat Many Parts: failed ${[...failed].join(', ')}` : 'Chat Many Parts: complete',
      )
    }),
  )
  void vscode.window.showInformationMessage('Chat Many Parts: ready')
}
