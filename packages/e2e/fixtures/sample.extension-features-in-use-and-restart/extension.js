const vscode = require('vscode')

const none = () => undefined
const range = new vscode.Range(0, 0, 0, 1)
const never = () => new Promise(() => {})

class InlineAdapter {
  constructor() {
    this.emitter = new vscode.EventEmitter()
    this.onDidSendMessage = this.emitter.event
  }
  handleMessage(message) {
    if (message.type !== 'request') {
      return
    }
    const body = message.command === 'threads' ? { threads: [] } : {}
    this.emitter.fire({ body, command: message.command, request_seq: message.seq, seq: 0, success: true, type: 'response' })
    if (message.command === 'disconnect') {
      this.emitter.fire({ event: 'terminated', seq: 0, type: 'event' })
    }
    if (message.command === 'initialize') {
      this.emitter.fire({ event: 'initialized', seq: 0, type: 'event' })
    }
  }
  dispose() {
    this.emitter.dispose()
  }
}

const steps = {
  chat: () =>
    vscode.chat.createChatParticipant('features-in-use.chat', (request, context, stream) => {
      stream.markdown('done')
    }),
  debug: async () => {
    const registration = vscode.debug.registerDebugAdapterDescriptorFactory('many-uses', {
      createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new InlineAdapter()),
    })
    await vscode.debug.startDebugging(undefined, { name: 'Features In Use', request: 'launch', type: 'many-uses' })
    // a running debug session would ask for confirmation before the restart
    await vscode.debug.stopDebugging()
    return registration
  },
  document: async () => {
    const registration = vscode.workspace.registerTextDocumentContentProvider('features-in-use', {
      provideTextDocumentContent: () => 'first line\nsecond line',
    })
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse('features-in-use:/document.txt'))
    const editor = await vscode.window.showTextDocument(document, { preview: false })
    const decoration = vscode.window.createTextEditorDecorationType({ after: { contentText: 'decoration' } })
    editor.setDecorations(decoration, [range])
    const controller = vscode.comments.createCommentController('features-in-use', 'Features In Use')
    controller.commentingRangeProvider = { provideCommentingRanges: () => [range] }
    controller.createCommentThread(document.uri, range, [
      { author: { name: 'author' }, body: 'comment', mode: vscode.CommentMode.Preview },
    ]).collapsibleState = vscode.CommentThreadCollapsibleState.Expanded
    return [registration, decoration, controller]
  },
  languageModel: () => [
    vscode.lm.registerLanguageModelChatProvider('many-uses', {
      provideLanguageModelChatInformation: () => [],
      provideLanguageModelChatResponse: async () => {},
      provideTokenCount: async () => 1,
    }),
    vscode.lm.registerTool('features_in_use_tool', { invoke: () => new vscode.LanguageModelToolResult([]) }),
    vscode.lm.registerMcpServerDefinitionProvider('many-uses', { provideMcpServerDefinitions: () => [] }),
  ],
  progress: () => {
    void vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Features In Use' }, never)
    void vscode.window.withProgress({ location: vscode.ProgressLocation.SourceControl }, never)
    return []
  },
  statusMessage: () => vscode.window.setStatusBarMessage('Features In Use'),
  tests: () => {
    const controller = vscode.tests.createTestController('features-in-use', 'Features In Use')
    const item = controller.createTestItem('one', 'One', vscode.Uri.parse('features-in-use:/document.txt'))
    item.range = range
    controller.items.add(item)
    const run = controller.createTestRun(new vscode.TestRunRequest([item]))
    run.started(item)
    run.appendOutput('output')
    return controller
  },
  webview: () => {
    const panel = vscode.window.createWebviewPanel(
      'featuresInUse.panel',
      'Features In Use Panel',
      { preserveFocus: true, viewColumn: vscode.ViewColumn.Beside },
      { enableScripts: true },
    )
    panel.webview.html = '<h1>features in use</h1>'
    panel.webview.onDidReceiveMessage(none)
    return []
  },
}

let count = 0

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('features-in-use.start', async () => {
      count++
      const failed = []
      for (const [name, step] of Object.entries(steps)) {
        try {
          context.subscriptions.push(...[await step()].flat())
        } catch (error) {
          failed.push(name)
          console.error(`features-in-use failed: ${name}: ${error}`)
        }
      }
      if (failed.length > 0) {
        vscode.window.showErrorMessage(`Features In Use: failed ${failed.join(', ')}`)
        return
      }
      vscode.window.showInformationMessage(count === 1 ? 'Features In Use: started in new host' : 'Features In Use: started in same host')
    }),
  )
}
