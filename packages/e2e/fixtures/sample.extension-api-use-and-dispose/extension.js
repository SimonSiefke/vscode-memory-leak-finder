const vscode = require('vscode')

const none = () => undefined
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const empty = () => []
const selector = [{ language: 'plaintext' }, { language: 'css' }]
const range = new vscode.Range(0, 0, 0, 1)

const registerLanguageFeatures = () => {
  const { languages } = vscode
  const legend = new vscode.SemanticTokensLegend(['class'], ['static'])
  return [
    languages.registerCompletionItemProvider(
      selector,
      {
        provideCompletionItems: () => [Object.assign(new vscode.CompletionItem('first'), { command: { command: 'noop', title: 'noop' } })],
      },
      '.',
    ),
    languages.registerInlineCompletionItemProvider(selector, { provideInlineCompletionItems: empty }),
    languages.registerCodeActionsProvider(selector, { provideCodeActions: () => [{ command: 'noop', title: 'Api Use Action' }] }),
    languages.registerCodeLensProvider(selector, {
      onDidChangeCodeLenses: new vscode.EventEmitter().event,
      provideCodeLenses: () => [new vscode.CodeLens(range, { command: 'noop', title: 'Api Use Lens' })],
    }),
    languages.registerDefinitionProvider(selector, { provideDefinition: (document) => new vscode.Location(document.uri, range) }),
    languages.registerImplementationProvider(selector, { provideImplementation: none }),
    languages.registerTypeDefinitionProvider(selector, { provideTypeDefinition: none }),
    languages.registerDeclarationProvider(selector, { provideDeclaration: none }),
    languages.registerHoverProvider(selector, { provideHover: () => new vscode.Hover('hover') }),
    languages.registerEvaluatableExpressionProvider(selector, { provideEvaluatableExpression: none }),
    languages.registerInlineValuesProvider(selector, {
      onDidChangeInlineValues: new vscode.EventEmitter().event,
      provideInlineValues: empty,
    }),
    languages.registerDocumentHighlightProvider(selector, { provideDocumentHighlights: empty }),
    languages.registerDocumentSymbolProvider(selector, {
      provideDocumentSymbols: () => [new vscode.DocumentSymbol('symbol', '', vscode.SymbolKind.Class, range, range)],
    }),
    languages.registerWorkspaceSymbolProvider({ provideWorkspaceSymbols: empty }),
    languages.registerReferenceProvider(selector, { provideReferences: (document) => [new vscode.Location(document.uri, range)] }),
    languages.registerRenameProvider(selector, { provideRenameEdits: none }),
    languages.registerDocumentSemanticTokensProvider(
      selector,
      { onDidChangeSemanticTokens: new vscode.EventEmitter().event, provideDocumentSemanticTokens: none },
      legend,
    ),
    languages.registerDocumentRangeSemanticTokensProvider(selector, { provideDocumentRangeSemanticTokens: none }, legend),
    languages.registerDocumentFormattingEditProvider(selector, { provideDocumentFormattingEdits: empty }),
    languages.registerDocumentRangeFormattingEditProvider(selector, { provideDocumentRangeFormattingEdits: empty }),
    languages.registerOnTypeFormattingEditProvider(selector, { provideOnTypeFormattingEdits: empty }, ';'),
    languages.registerSignatureHelpProvider(
      selector,
      {
        provideSignatureHelp: () =>
          Object.assign(new vscode.SignatureHelp(), {
            signatures: [new vscode.SignatureInformation('signature')],
            activeSignature: 0,
            activeParameter: 0,
          }),
      },
      '(',
    ),
    languages.registerDocumentLinkProvider(selector, {
      provideDocumentLinks: () => [new vscode.DocumentLink(range, vscode.Uri.parse('https://example.com'))],
    }),
    languages.registerColorProvider(selector, { provideColorPresentations: empty, provideDocumentColors: empty }),
    languages.registerInlayHintsProvider(selector, {
      onDidChangeInlayHints: new vscode.EventEmitter().event,
      provideInlayHints: () => [new vscode.InlayHint(range.end, 'hint')],
    }),
    languages.registerFoldingRangeProvider(selector, {
      onDidChangeFoldingRanges: new vscode.EventEmitter().event,
      provideFoldingRanges: empty,
    }),
    languages.registerSelectionRangeProvider(selector, { provideSelectionRanges: empty }),
    languages.registerCallHierarchyProvider(selector, {
      prepareCallHierarchy: none,
      provideCallHierarchyIncomingCalls: empty,
      provideCallHierarchyOutgoingCalls: empty,
    }),
    languages.registerTypeHierarchyProvider(selector, {
      prepareTypeHierarchy: none,
      provideTypeHierarchySubtypes: empty,
      provideTypeHierarchySupertypes: empty,
    }),
    languages.registerLinkedEditingRangeProvider(selector, { provideLinkedEditingRanges: none }),
    languages.registerDocumentDropEditProvider(selector, { provideDocumentDropEdits: none }),
    languages.registerDocumentPasteEditProvider(
      selector,
      { provideDocumentPasteEdits: none },
      { pasteMimeTypes: ['text/plain'], providedPasteEditKinds: [vscode.DocumentDropOrPasteEditKind.Text] },
    ),
    languages.setLanguageConfiguration('api-use', { wordPattern: /\w+/ }),
  ]
}

const steps = {
  authentication: () =>
    vscode.authentication.registerAuthenticationProvider('api-use', 'Api Use', {
      createSession: async () => {
        throw new Error('not supported')
      },
      getSessions: async () => [],
      onDidChangeSessions: new vscode.EventEmitter().event,
      removeSession: async () => {},
    }),
  comments: () => {
    const controller = vscode.comments.createCommentController('api-use', 'Api Use')
    controller.commentingRangeProvider = { provideCommentingRanges: empty }
    controller.createCommentThread(vscode.Uri.parse('api-use-text:/comment.txt'), range, [])
    return controller
  },
  customEditor: () =>
    vscode.window.registerCustomEditorProvider(
      'apiUse.custom',
      { resolveCustomTextEditor: () => {} },
      { supportsMultipleEditorsPerDocument: true },
    ),
  debug: () => [
    vscode.debug.registerDebugConfigurationProvider('api-use', { provideDebugConfigurations: empty }),
    vscode.debug.registerDebugAdapterDescriptorFactory('api-use', { createDebugAdapterDescriptor: none }),
    vscode.debug.registerDebugAdapterTrackerFactory('api-use', { createDebugAdapterTracker: none }),
  ],
  decorations: () => [
    vscode.window.registerFileDecorationProvider({ provideFileDecoration: none }),
    vscode.window.createTextEditorDecorationType({ color: 'red' }),
  ],
  diagnostics: () => {
    const collection = vscode.languages.createDiagnosticCollection('api-use')
    collection.set(vscode.Uri.parse('api-use-text:/diagnostic.txt'), [new vscode.Diagnostic(range, 'api use')])
    return collection
  },
  documentContent: () => vscode.workspace.registerTextDocumentContentProvider('api-use-text', { provideTextDocumentContent: () => 'text' }),
  fileSystem: () =>
    vscode.workspace.registerFileSystemProvider('api-use-fs', {
      createDirectory: () => {},
      delete: () => {},
      onDidChangeFile: new vscode.EventEmitter().event,
      readDirectory: empty,
      readFile: () => new Uint8Array(),
      rename: () => {},
      stat: () => ({ ctime: 0, mtime: 0, size: 0, type: vscode.FileType.File }),
      watch: () => new vscode.Disposable(() => {}),
      writeFile: () => {},
    }),
  fileWatcher: () => {
    const watcher = vscode.workspace.createFileSystemWatcher('**/*.apiuse')
    return [watcher, watcher.onDidChange(none)]
  },
  languageFeatures: registerLanguageFeatures,
  languageStatus: () => vscode.languages.createLanguageStatusItem('api-use', selector),
  notebooks: () => {
    const controller = vscode.notebooks.createNotebookController('api-use', 'api-use-notebook', 'Api Use')
    const messaging = vscode.notebooks.createRendererMessaging('api-use-renderer')
    return [
      controller,
      messaging.onDidReceiveMessage(none),
      vscode.notebooks.registerNotebookCellStatusBarItemProvider('api-use-notebook', { provideCellStatusBarItems: empty }),
      vscode.workspace.registerNotebookSerializer('api-use-notebook', {
        deserializeNotebook: () => new vscode.NotebookData([]),
        serializeNotebook: () => new Uint8Array(),
      }),
    ]
  },
  output: () => [vscode.window.createOutputChannel('Api Use'), vscode.window.createOutputChannel('Api Use Log', { log: true })],
  participants: () => [
    vscode.workspace.onWillSaveTextDocument(none),
    vscode.workspace.onWillSaveNotebookDocument(none),
    vscode.workspace.onWillCreateFiles(none),
    vscode.workspace.onWillDeleteFiles(none),
    vscode.workspace.onWillRenameFiles(none),
  ],
  quickInput: () => [vscode.window.createQuickPick(), vscode.window.createInputBox()],
  scm: () => {
    const control = vscode.scm.createSourceControl('api-use', 'Api Use')
    control.quickDiffProvider = { provideOriginalResource: none }
    const group = control.createResourceGroup('changes', 'Changes')
    group.resourceStates = [{ resourceUri: vscode.Uri.parse('api-use-text:/scm.txt') }]
    return [group, control]
  },
  statusBar: () => {
    const item = vscode.window.createStatusBarItem('api-use', vscode.StatusBarAlignment.Left)
    item.text = 'Api Use'
    item.show()
    return item
  },
  tasks: () => vscode.tasks.registerTaskProvider('api-use', { provideTasks: empty, resolveTask: none }),
  terminal: () => [
    vscode.window.registerTerminalLinkProvider({ handleTerminalLink: none, provideTerminalLinks: empty }),
    vscode.window.registerTerminalProfileProvider('apiUse.profile', { provideTerminalProfile: none }),
  ],
  tests: () => {
    const controller = vscode.tests.createTestController('api-use', 'Api Use')
    controller.items.add(controller.createTestItem('one', 'One', vscode.Uri.parse('api-use-text:/test.txt')))
    controller.createRunProfile('Run', vscode.TestRunProfileKind.Run, none, true)
    controller.createRunProfile('Coverage', vscode.TestRunProfileKind.Coverage, none, true)
    return controller
  },
  tree: () => {
    const provider = {
      getChildren: () => ['one', 'two'],
      getTreeItem: (element) => new vscode.TreeItem(element),
      onDidChangeTreeData: new vscode.EventEmitter().event,
    }
    return vscode.window.createTreeView('apiUse.tree', { treeDataProvider: provider })
  },
  uriHandler: () => vscode.window.registerUriHandler({ handleUri: none }),
  webviews: () => [
    vscode.window.registerWebviewPanelSerializer('apiUse.panel', { deserializeWebviewPanel: async () => {} }),
    vscode.window.registerWebviewViewProvider('apiUse.webview', {
      resolveWebviewView: (view) => {
        view.webview.html = '<h1>api use</h1>'
      },
    }),
  ],
}

const useFeatures = async (document) => {
  const position = new vscode.Position(0, 1)
  const { uri } = document
  const execute = vscode.commands.executeCommand
  const all = new vscode.Range(0, 0, 1, 0)
  await execute('vscode.executeCompletionItemProvider', uri, position, undefined, 1)
  await execute('vscode.executeCodeActionProvider', uri, all)
  await execute('vscode.executeCodeLensProvider', uri, 1)
  await execute('vscode.executeHoverProvider', uri, position)
  await execute('vscode.executeDefinitionProvider', uri, position)
  await execute('vscode.executeReferenceProvider', uri, position)
  await execute('vscode.executeDocumentSymbolProvider', uri)
  await execute('vscode.executeWorkspaceSymbolProvider', 'a')
  await execute('vscode.executeLinkProvider', uri, 1)
  await execute('vscode.executeInlayHintProvider', uri, all)
  await execute('vscode.executeSignatureHelpProvider', uri, position)
  await execute('vscode.executeDocumentHighlights', uri, position)
  await execute('vscode.executeFormatDocumentProvider', uri, {})
  await execute('vscode.executeDocumentColorProvider', uri)
  await execute('vscode.prepareCallHierarchy', uri, position)
  await execute('vscode.prepareTypeHierarchy', uri, position)
  await execute('vscode.executeSelectionRangeProvider', uri, [position])
}

const uses = {
  editor: async () => {
    const document = await vscode.workspace.openTextDocument({ content: 'first(a)\nsecond line\n', language: 'plaintext' })
    const editor = await vscode.window.showTextDocument(document, { preview: false })
    const decoration = vscode.window.createTextEditorDecorationType({ after: { contentText: 'decoration' } })
    editor.setDecorations(decoration, [{ hoverMessage: 'hover', range }])
    await useFeatures(document)
    await sleep(500)
    return decoration
  },
  events: () => {
    const { debug, extensions, tasks, window, workspace } = vscode
    return [
      window.onDidChangeActiveTextEditor(none),
      window.onDidChangeTextEditorSelection(none),
      window.onDidChangeVisibleTextEditors(none),
      window.onDidChangeWindowState(none),
      window.onDidChangeActiveColorTheme(none),
      window.onDidOpenTerminal(none),
      window.onDidStartTerminalShellExecution(none),
      window.tabGroups.onDidChangeTabs(none),
      workspace.onDidChangeConfiguration(none),
      workspace.onDidChangeTextDocument(none),
      workspace.onDidChangeWorkspaceFolders(none),
      workspace.onDidOpenNotebookDocument(none),
      debug.onDidChangeBreakpoints(none),
      debug.onDidStartDebugSession(none),
      tasks.onDidStartTask(none),
      extensions.onDidChange(none),
      vscode.authentication.onDidChangeSessions(none),
      vscode.env.onDidChangeLogLevel(none),
      vscode.lm.onDidChangeChatModels(none),
    ]
  },
  languageModel: () => [
    vscode.lm.registerTool('api_use_tool', { invoke: () => new vscode.LanguageModelToolResult([]) }),
    vscode.lm.registerMcpServerDefinitionProvider('api-use', { provideMcpServerDefinitions: () => [] }),
  ],
  progress: async () => {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Api Use' }, () => sleep(200))
    await vscode.window.withProgress(
      { cancellable: true, location: vscode.ProgressLocation.Notification, title: 'Api Use' },
      async (progress) => {
        progress.report({ increment: 50, message: 'half' })
        await sleep(300)
      },
    )
    return []
  },
  quickInputShown: async () => {
    const pick = vscode.window.createQuickPick()
    pick.buttons = [vscode.QuickInputButtons.Back]
    pick.items = [{ buttons: [{ iconPath: new vscode.ThemeIcon('close') }], label: 'one' }, { label: 'two' }]
    pick.show()
    await sleep(200)
    pick.hide()
    const input = vscode.window.createInputBox()
    input.show()
    await sleep(200)
    input.hide()
    return [pick, input]
  },
  statusMessage: () => vscode.window.setStatusBarMessage('Api Use'),
  taskRun: async () => {
    const task = new vscode.Task(
      { type: 'api-use' },
      vscode.TaskScope.Workspace,
      'run',
      'api-use',
      new vscode.CustomExecution(async () => {
        const write = new vscode.EventEmitter()
        const close = new vscode.EventEmitter()
        return { close: none, onDidClose: close.event, onDidWrite: write.event, open: () => close.fire(0) }
      }),
    )
    task.presentationOptions = { close: true, reveal: vscode.TaskRevealKind.Silent }
    const ended = new Promise((resolve) => {
      const listener = vscode.tasks.onDidEndTask(() => {
        listener.dispose()
        resolve()
      })
    })
    await vscode.tasks.executeTask(task)
    await ended
    return []
  },
  testRun: () => {
    const controller = vscode.tests.createTestController('api-use-run', 'Api Use Run')
    const item = controller.createTestItem('one', 'One')
    controller.items.add(item)
    const run = controller.createTestRun(new vscode.TestRunRequest([item]), 'run', false)
    run.started(item)
    run.appendOutput('output')
    run.passed(item)
    run.end()
    return controller
  },
  treeShown: async () => {
    await vscode.commands.executeCommand('apiUse.tree.focus')
    await sleep(300)
    return []
  },
  webview: async () => {
    const panel = vscode.window.createWebviewPanel('apiUse.panel', 'Api Use Panel', vscode.ViewColumn.Active, { enableScripts: true })
    const listener = panel.webview.onDidReceiveMessage(none)
    panel.webview.html = '<h1>api use</h1><script>acquireVsCodeApi().postMessage(1)</script>'
    await panel.webview.postMessage('hello')
    await sleep(300)
    return [listener, panel]
  },
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('noop', none),
    vscode.commands.registerCommand('api-use.run', async () => {
      const failed = []
      const disposables = []
      for (const [name, step] of Object.entries({ ...steps, ...uses })) {
        try {
          disposables.push(...[await step()].flat())
        } catch (error) {
          failed.push(`${name}: ${error}`)
        }
      }
      for (const disposable of disposables.reverse()) {
        disposable.dispose()
      }
      await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor')
      await vscode.commands.executeCommand('workbench.action.closeAllEditors')
      await sleep(300)
      if (failed.length > 0) {
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'failed.txt'),
          new TextEncoder().encode(failed.join('\n')),
        )
      }
      void vscode.window.showInformationMessage(failed.length > 0 ? 'Api Use: failed' : 'Api Use: complete')
    }),
  )
  void vscode.window.showInformationMessage('Api Use: ready')
}
