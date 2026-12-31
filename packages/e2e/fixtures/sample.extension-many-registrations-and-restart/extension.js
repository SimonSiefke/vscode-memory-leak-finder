const vscode = require('vscode')

const none = () => undefined
const empty = () => []
const selector = [{ language: 'plaintext' }, { language: 'css' }]
const range = new vscode.Range(0, 0, 0, 1)

const registerLanguageFeatures = () => {
  const { languages } = vscode
  const legend = new vscode.SemanticTokensLegend(['class'], ['static'])
  return [
    languages.registerCompletionItemProvider(selector, { provideCompletionItems: empty }, '.'),
    languages.registerInlineCompletionItemProvider(selector, { provideInlineCompletionItems: empty }),
    languages.registerCodeActionsProvider(selector, { provideCodeActions: empty }),
    languages.registerCodeLensProvider(selector, { onDidChangeCodeLenses: new vscode.EventEmitter().event, provideCodeLenses: empty }),
    languages.registerDefinitionProvider(selector, { provideDefinition: none }),
    languages.registerImplementationProvider(selector, { provideImplementation: none }),
    languages.registerTypeDefinitionProvider(selector, { provideTypeDefinition: none }),
    languages.registerDeclarationProvider(selector, { provideDeclaration: none }),
    languages.registerHoverProvider(selector, { provideHover: none }),
    languages.registerEvaluatableExpressionProvider(selector, { provideEvaluatableExpression: none }),
    languages.registerInlineValuesProvider(selector, {
      onDidChangeInlineValues: new vscode.EventEmitter().event,
      provideInlineValues: empty,
    }),
    languages.registerDocumentHighlightProvider(selector, { provideDocumentHighlights: empty }),
    languages.registerDocumentSymbolProvider(selector, { provideDocumentSymbols: empty }),
    languages.registerWorkspaceSymbolProvider({ provideWorkspaceSymbols: empty }),
    languages.registerReferenceProvider(selector, { provideReferences: empty }),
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
    languages.registerSignatureHelpProvider(selector, { provideSignatureHelp: none }, '('),
    languages.registerDocumentLinkProvider(selector, { provideDocumentLinks: empty }),
    languages.registerColorProvider(selector, { provideColorPresentations: empty, provideDocumentColors: empty }),
    languages.registerInlayHintsProvider(selector, { onDidChangeInlayHints: new vscode.EventEmitter().event, provideInlayHints: empty }),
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
    languages.setLanguageConfiguration('many-registrations', { wordPattern: /\w+/ }),
  ]
}

const steps = {
  authentication: () =>
    vscode.authentication.registerAuthenticationProvider('many-registrations', 'Many Registrations', {
      createSession: async () => {
        throw new Error('not supported')
      },
      getSessions: async () => [],
      onDidChangeSessions: new vscode.EventEmitter().event,
      removeSession: async () => {},
    }),
  comments: () => {
    const controller = vscode.comments.createCommentController('many-registrations', 'Many Registrations')
    controller.commentingRangeProvider = { provideCommentingRanges: empty }
    controller.createCommentThread(vscode.Uri.parse('many-registrations-text:/comment.txt'), range, [])
    return controller
  },
  customEditor: () =>
    vscode.window.registerCustomEditorProvider(
      'manyRegistrations.custom',
      { resolveCustomTextEditor: () => {} },
      { supportsMultipleEditorsPerDocument: true },
    ),
  debug: () => [
    vscode.debug.registerDebugConfigurationProvider('many-registrations', { provideDebugConfigurations: empty }),
    vscode.debug.registerDebugAdapterDescriptorFactory('many-registrations', { createDebugAdapterDescriptor: none }),
    vscode.debug.registerDebugAdapterTrackerFactory('many-registrations', { createDebugAdapterTracker: none }),
  ],
  decorations: () => [
    vscode.window.registerFileDecorationProvider({ provideFileDecoration: none }),
    vscode.window.createTextEditorDecorationType({ color: 'red' }),
  ],
  diagnostics: () => {
    const collection = vscode.languages.createDiagnosticCollection('many-registrations')
    collection.set(vscode.Uri.parse('many-registrations-text:/diagnostic.txt'), [new vscode.Diagnostic(range, 'many registrations')])
    return collection
  },
  documentContent: () =>
    vscode.workspace.registerTextDocumentContentProvider('many-registrations-text', { provideTextDocumentContent: () => 'text' }),
  fileSystem: () =>
    vscode.workspace.registerFileSystemProvider('many-registrations-fs', {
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
    const watcher = vscode.workspace.createFileSystemWatcher('**/*.manyreg')
    return [watcher, watcher.onDidChange(none)]
  },
  languageFeatures: registerLanguageFeatures,
  languageStatus: () => vscode.languages.createLanguageStatusItem('many-registrations', selector),
  notebooks: () => {
    const controller = vscode.notebooks.createNotebookController('many-registrations', 'many-registrations-notebook', 'Many Registrations')
    const messaging = vscode.notebooks.createRendererMessaging('many-registrations-renderer')
    return [
      controller,
      messaging.onDidReceiveMessage(none),
      vscode.notebooks.registerNotebookCellStatusBarItemProvider('many-registrations-notebook', { provideCellStatusBarItems: empty }),
      vscode.workspace.registerNotebookSerializer('many-registrations-notebook', {
        deserializeNotebook: () => new vscode.NotebookData([]),
        serializeNotebook: () => new Uint8Array(),
      }),
    ]
  },
  output: () => [
    vscode.window.createOutputChannel('Many Registrations'),
    vscode.window.createOutputChannel('Many Registrations Log', { log: true }),
  ],
  participants: () => [
    vscode.workspace.onWillSaveTextDocument(none),
    vscode.workspace.onWillSaveNotebookDocument(none),
    vscode.workspace.onWillCreateFiles(none),
    vscode.workspace.onWillDeleteFiles(none),
    vscode.workspace.onWillRenameFiles(none),
  ],
  quickInput: () => [vscode.window.createQuickPick(), vscode.window.createInputBox()],
  scm: () => {
    const control = vscode.scm.createSourceControl('many-registrations', 'Many Registrations')
    control.quickDiffProvider = { provideOriginalResource: none }
    const group = control.createResourceGroup('changes', 'Changes')
    group.resourceStates = [{ resourceUri: vscode.Uri.parse('many-registrations-text:/scm.txt') }]
    return [group, control]
  },
  statusBar: () => {
    const item = vscode.window.createStatusBarItem('many-registrations', vscode.StatusBarAlignment.Left)
    item.text = 'Many Registrations'
    item.show()
    return item
  },
  tasks: () => vscode.tasks.registerTaskProvider('many-registrations', { provideTasks: empty, resolveTask: none }),
  terminal: () => [
    vscode.window.registerTerminalLinkProvider({ handleTerminalLink: none, provideTerminalLinks: empty }),
    vscode.window.registerTerminalProfileProvider('manyRegistrations.profile', { provideTerminalProfile: none }),
  ],
  tests: () => {
    const controller = vscode.tests.createTestController('many-registrations', 'Many Registrations')
    controller.items.add(controller.createTestItem('one', 'One', vscode.Uri.parse('many-registrations-text:/test.txt')))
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
    return vscode.window.createTreeView('manyRegistrations.tree', { treeDataProvider: provider })
  },
  uriHandler: () => vscode.window.registerUriHandler({ handleUri: none }),
  webviews: () => [
    vscode.window.registerWebviewPanelSerializer('manyRegistrations.panel', { deserializeWebviewPanel: async () => {} }),
    vscode.window.registerWebviewViewProvider('manyRegistrations.webview', {
      resolveWebviewView: (view) => {
        view.webview.html = '<h1>many registrations</h1>'
      },
    }),
  ],
}

let count = 0

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('many-registrations.register', () => {
      count++
      const failed = []
      for (const [name, step] of Object.entries(steps)) {
        try {
          context.subscriptions.push(...[step()].flat())
        } catch (error) {
          failed.push(name)
          console.error(`many-registrations failed: ${name}: ${error}`)
        }
      }
      if (failed.length > 0) {
        vscode.window.showErrorMessage(`Many Registrations: failed ${failed.join(', ')}`)
        return
      }
      vscode.window.showInformationMessage(count === 1 ? 'Many Registrations: done in new host' : 'Many Registrations: done in same host')
    }),
  )
}
