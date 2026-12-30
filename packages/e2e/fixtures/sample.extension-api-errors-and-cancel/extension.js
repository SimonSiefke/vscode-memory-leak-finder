const vscode = require('vscode')

const none = () => undefined
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const range = new vscode.Range(0, 0, 0, 1)
const selector = [{ language: 'plaintext' }]
const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)
const execute = vscode.commands.executeCommand

const fail = () => {
  throw new Error('api error')
}
const reject = async () => {
  await sleep(10)
  throw new Error('api error')
}
// answers only once it is canceled
const untilCanceled = (...args) => {
  const token = args.find((arg) => arg?.onCancellationRequested)
  return new Promise((resolve) => {
    if (!token || token.isCancellationRequested) {
      resolve(undefined)
      return
    }
    token.onCancellationRequested(() => resolve(undefined))
  })
}
const ignore = (promise) => Promise.race([Promise.resolve(promise).then(none, none), sleep(4000)])
const closeEditors = () => execute('workbench.action.closeAllEditors')

const registerFeatures = (answer) => {
  const { languages } = vscode
  const legend = new vscode.SemanticTokensLegend(['class'], ['static'])
  return [
    languages.registerCompletionItemProvider(selector, { provideCompletionItems: answer }, '.'),
    languages.registerCodeActionsProvider(selector, { provideCodeActions: answer }),
    languages.registerCodeLensProvider(selector, { provideCodeLenses: answer }),
    languages.registerDefinitionProvider(selector, { provideDefinition: answer }),
    languages.registerHoverProvider(selector, { provideHover: answer }),
    languages.registerDocumentHighlightProvider(selector, { provideDocumentHighlights: answer }),
    languages.registerDocumentSymbolProvider(selector, { provideDocumentSymbols: answer }),
    languages.registerReferenceProvider(selector, { provideReferences: answer }),
    languages.registerRenameProvider(selector, { prepareRename: answer, provideRenameEdits: answer }),
    languages.registerDocumentSemanticTokensProvider(selector, { provideDocumentSemanticTokens: answer }, legend),
    languages.registerDocumentFormattingEditProvider(selector, { provideDocumentFormattingEdits: answer }),
    languages.registerSignatureHelpProvider(selector, { provideSignatureHelp: answer }, '('),
    languages.registerDocumentLinkProvider(selector, { provideDocumentLinks: answer }),
    languages.registerColorProvider(selector, { provideColorPresentations: answer, provideDocumentColors: answer }),
    languages.registerInlayHintsProvider(selector, { provideInlayHints: answer }),
    languages.registerFoldingRangeProvider(selector, { provideFoldingRanges: answer }),
    languages.registerInlineCompletionItemProvider(selector, { provideInlineCompletionItems: answer }),
    languages.registerLinkedEditingRangeProvider(selector, { provideLinkedEditingRanges: answer }),
  ]
}

const useFeatures = async (answer) => {
  const disposables = registerFeatures(answer)
  const document = await vscode.workspace.openTextDocument(inWorkspace('file.txt'))
  const editor = await vscode.window.showTextDocument(document, { preview: false })
  for (const id of [
    'editor.action.triggerSuggest',
    'editor.action.triggerParameterHints',
    'editor.action.showHover',
    'editor.action.quickFix',
    'editor.action.inlineSuggest.trigger',
    'editor.action.goToReferences',
    'editor.action.revealDefinition',
    'editor.action.formatDocument',
  ]) {
    void ignore(execute(id))
    await sleep(120)
    editor.selection = new vscode.Selection(0, editor.selection.active.character === 0 ? 2 : 0, 0, 2)
  }
  await sleep(400)
  await closeEditors()
  return disposables
}

const steps = {
  featuresFail: () => useFeatures(reject),
  featuresCanceled: () => useFeatures(untilCanceled),
  progress: async () => {
    void ignore(
      vscode.window.withProgress({ cancellable: true, location: vscode.ProgressLocation.Notification, title: 'Api Errors' }, (_, token) =>
        Promise.race([untilCanceled(token), sleep(1500)]),
      ),
    )
    void ignore(vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Api Errors' }, reject))
    void ignore(vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Api Errors' }, reject))
    await sleep(500)
    await execute('notifications.focusToasts')
    await ignore(execute('notification.clear'))
    await sleep(1200)
    await execute('notifications.clearAll')
    return []
  },
  messages: async () => {
    void ignore(vscode.window.showErrorMessage('Api Errors message', 'One', 'Two'))
    void ignore(vscode.window.showInformationMessage('Api Errors message', { title: 'One' }))
    await sleep(300)
    await execute('notifications.clearAll')
    return []
  },
  quickInput: async () => {
    const source = new vscode.CancellationTokenSource()
    void ignore(vscode.window.showQuickPick(['one', 'two'], {}, source.token))
    await sleep(200)
    source.cancel()
    source.dispose()
    void ignore(vscode.window.showQuickPick(reject()))
    await sleep(200)
    const inputSource = new vscode.CancellationTokenSource()
    void ignore(vscode.window.showInputBox({ validateInput: reject, value: 'value' }, inputSource.token))
    await sleep(200)
    inputSource.cancel()
    inputSource.dispose()
    const pick = vscode.window.createQuickPick()
    pick.items = [{ label: 'one' }]
    pick.busy = true
    pick.show()
    await sleep(200)
    // disposed while it is visible
    return pick
  },
  customEditor: async () => {
    const registration = vscode.window.registerCustomEditorProvider('apiErrors.custom', { resolveCustomTextEditor: reject })
    await ignore(execute('vscode.openWith', inWorkspace('file.apierrors'), 'apiErrors.custom'))
    await sleep(500)
    await closeEditors()
    return registration
  },
  webviews: async () => {
    const early = vscode.window.createWebviewPanel('apiErrors.panel', 'Early', vscode.ViewColumn.Active, {})
    early.dispose()
    const panel = vscode.window.createWebviewPanel('apiErrors.panel', 'Panel', vscode.ViewColumn.Active, { enableScripts: true })
    panel.webview.html = '<script>acquireVsCodeApi().postMessage(1)</script>'
    panel.webview.onDidReceiveMessage(fail)
    void ignore(panel.webview.postMessage('hello'))
    await sleep(400)
    panel.dispose()
    const registration = vscode.window.registerWebviewViewProvider('apiErrors.webview', { resolveWebviewView: reject })
    await ignore(execute('apiErrors.webview.focus'))
    await sleep(300)
    return registration
  },
  fileSystem: async () => {
    const registration = vscode.workspace.registerFileSystemProvider('api-errors-fs', {
      createDirectory: fail,
      delete: fail,
      onDidChangeFile: new vscode.EventEmitter().event,
      readDirectory: fail,
      readFile: reject,
      rename: fail,
      stat: () => ({ ctime: 0, mtime: 0, size: 5, type: vscode.FileType.File }),
      watch: () => new vscode.Disposable(none),
      writeFile: reject,
    })
    await ignore(execute('vscode.open', vscode.Uri.parse('api-errors-fs:/file.txt')))
    await sleep(300)
    await ignore(vscode.workspace.openTextDocument(vscode.Uri.parse('api-errors-fs:/other.txt')))
    await ignore(vscode.workspace.fs.writeFile(vscode.Uri.parse('api-errors-fs:/other.txt'), new Uint8Array()))
    await closeEditors()
    return registration
  },
  documentContent: async () => {
    const registration = vscode.workspace.registerTextDocumentContentProvider('api-errors-text', { provideTextDocumentContent: reject })
    await ignore(vscode.workspace.openTextDocument(vscode.Uri.parse('api-errors-text:/file.txt')))
    await ignore(execute('vscode.diff', vscode.Uri.parse('api-errors-text:/a.txt'), vscode.Uri.parse('api-errors-text:/b.txt'), 'diff'))
    await sleep(300)
    await closeEditors()
    return registration
  },
  notebookOpenFails: async () => {
    const registration = vscode.workspace.registerNotebookSerializer('api-errors-notebook', {
      deserializeNotebook: reject,
      serializeNotebook: reject,
    })
    await ignore(execute('vscode.openWith', inWorkspace('file.apierrorsnb'), 'api-errors-notebook'))
    await sleep(400)
    await closeEditors()
    return registration
  },
  notebookRunFails: async () => {
    const registration = vscode.workspace.registerNotebookSerializer(
      'api-errors-run',
      {
        deserializeNotebook: () =>
          new vscode.NotebookData([
            new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'fail', 'plaintext'),
            new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'wait', 'plaintext'),
          ]),
        serializeNotebook: () => new Uint8Array(),
      },
      { transientOutputs: true },
    )
    const controller = vscode.notebooks.createNotebookController('api-errors-run', 'api-errors-run', 'Api Errors')
    controller.executeHandler = async (cells) => {
      for (const cell of cells) {
        const execution = controller.createNotebookCellExecution(cell)
        execution.start(Date.now())
        if (cell.index === 0) {
          await execution.replaceOutput(new vscode.NotebookCellOutput([vscode.NotebookCellOutputItem.error(new Error('api error'))]))
          execution.end(false, Date.now())
        }
      }
      throw new Error('api error')
    }
    await ignore(execute('vscode.openWith', inWorkspace('file.apierrorsrun'), 'api-errors-run'))
    const notebook = vscode.workspace.notebookDocuments.find((item) => item.notebookType === 'api-errors-run')
    if (!notebook) {
      throw new Error('notebook not open')
    }
    controller.updateNotebookAffinity(notebook, vscode.NotebookControllerAffinity.Preferred)
    await sleep(300)
    void ignore(execute('notebook.execute'))
    await sleep(1000)
    // the second cell is still running
    await closeEditors()
    await sleep(300)
    return [controller, registration]
  },
  debugFails: async () => {
    const registrations = [
      vscode.debug.registerDebugAdapterDescriptorFactory('api-errors', { createDebugAdapterDescriptor: reject }),
      vscode.debug.registerDebugAdapterTrackerFactory('api-errors', { createDebugAdapterTracker: reject }),
    ]
    void ignore(
      vscode.debug.startDebugging(
        undefined,
        { name: 'Api Errors', request: 'launch', type: 'api-errors' },
        { suppressDebugStatusbar: true },
      ),
    )
    await sleep(1000)
    await execute('notifications.clearAll')
    return registrations
  },
  taskFails: async () => {
    const run = async (open) => {
      const task = new vscode.Task(
        { type: 'api-errors' },
        vscode.TaskScope.Workspace,
        'run',
        'api-errors',
        new vscode.CustomExecution(async () => {
          const write = new vscode.EventEmitter()
          const close = new vscode.EventEmitter()
          return { close: none, onDidClose: close.event, onDidWrite: write.event, open: () => open(close) }
        }),
      )
      task.presentationOptions = { close: true, reveal: vscode.TaskRevealKind.Silent }
      const execution = await vscode.tasks.executeTask(task)
      await sleep(300)
      execution.terminate()
      await sleep(300)
    }
    await ignore(run(none))
    await ignore(run((close) => close.fire(1)))
    const registration = vscode.tasks.registerTaskProvider('api-errors', { provideTasks: reject, resolveTask: reject })
    await ignore(vscode.tasks.fetchTasks({ type: 'api-errors' }))
    return registration
  },
  terminals: async () => {
    const pty = (open) => {
      const write = new vscode.EventEmitter()
      const close = new vscode.EventEmitter()
      return { close: none, onDidClose: close.event, onDidWrite: write.event, open: () => open(close) }
    }
    // closed before it is ready
    vscode.window.createTerminal({ name: 'early', pty: pty(none) }).dispose()
    const failed = vscode.window.createTerminal({ name: 'failed', pty: pty((close) => close.fire(1)) })
    failed.show(true)
    await sleep(500)
    const registration = vscode.window.registerTerminalLinkProvider({ handleTerminalLink: none, provideTerminalLinks: reject })
    const terminal = vscode.window.createTerminal({ name: 'links', pty: pty(none) })
    terminal.show(true)
    await sleep(300)
    await execute('notifications.clearAll')
    return [registration, terminal, failed]
  },
  tests: async () => {
    const controller = vscode.tests.createTestController('api-errors', 'Api Errors')
    controller.resolveHandler = reject
    controller.refreshHandler = reject
    const item = controller.createTestItem('one', 'One', inWorkspace('file.txt'))
    item.canResolveChildren = true
    controller.items.add(item)
    controller.createRunProfile('Run', vscode.TestRunProfileKind.Run, reject, true)
    // never ended
    const run = controller.createTestRun(new vscode.TestRunRequest([item]), 'run', false)
    run.started(item)
    run.failed(item, new vscode.TestMessage('failed'))
    void ignore(execute('testing.runAll'))
    void ignore(execute('testing.refreshTests'))
    await sleep(500)
    return controller
  },
  tree: async () => {
    const tree = vscode.window.createTreeView('apiErrors.tree', {
      treeDataProvider: { getChildren: reject, getParent: none, getTreeItem: reject },
    })
    void ignore(execute('apiErrors.tree.focus'))
    await sleep(300)
    void ignore(tree.reveal('missing'))
    await sleep(200)
    return tree
  },
  saves: async () => {
    const registrations = [
      vscode.workspace.onWillSaveTextDocument((event) => event.waitUntil(reject())),
      vscode.workspace.onWillRenameFiles((event) => event.waitUntil(reject())),
      vscode.workspace.onWillCreateFiles((event) => event.waitUntil(reject())),
    ]
    const document = await vscode.workspace.openTextDocument(inWorkspace('save.txt'))
    const editor = await vscode.window.showTextDocument(document, { preview: false })
    await editor.edit((builder) => builder.insert(new vscode.Position(0, 0), 'a'))
    await ignore(document.save())
    const edit = new vscode.WorkspaceEdit()
    edit.renameFile(inWorkspace('missing.txt'), inWorkspace('missing2.txt'))
    await ignore(vscode.workspace.applyEdit(edit))
    const edit2 = new vscode.WorkspaceEdit()
    edit2.insert(inWorkspace('missing.txt'), new vscode.Position(0, 0), 'a')
    await ignore(vscode.workspace.applyEdit(edit2))
    await closeEditors()
    return registrations
  },
  comments: async () => {
    const controller = vscode.comments.createCommentController('api-errors', 'Api Errors')
    controller.commentingRangeProvider = { provideCommentingRanges: reject }
    controller.reactionHandler = reject
    await vscode.window.showTextDocument(inWorkspace('file.txt'))
    const comment = { author: { name: 'Api' }, body: 'comment', mode: vscode.CommentMode.Editing }
    const thread = controller.createCommentThread(inWorkspace('file.txt'), range, [comment])
    thread.collapsibleState = vscode.CommentThreadCollapsibleState.Expanded
    await sleep(500)
    await closeEditors()
    return controller
  },
  scm: async () => {
    const control = vscode.scm.createSourceControl('api-errors', 'Api Errors', vscode.workspace.workspaceFolders[0].uri)
    control.quickDiffProvider = { provideOriginalResource: reject }
    control.inputBox.value = 'text'
    await vscode.window.showTextDocument(inWorkspace('file.txt'))
    await sleep(400)
    await closeEditors()
    return control
  },
  others: async () => [
    vscode.window.registerFileDecorationProvider({ provideFileDecoration: reject }),
    vscode.window.registerUriHandler({ handleUri: fail }),
  ],
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('api-errors.run', async () => {
      const failed = []
      let current = ''
      const watchdog = setTimeout(() => {
        void vscode.workspace.fs.writeFile(
          inWorkspace('failed.txt'),
          new TextEncoder().encode(['stuck in ' + current, ...failed].join('\n')),
        )
      }, 80_000)
      for (const [name, step] of Object.entries(steps)) {
        current = name
        try {
          const result = await Promise.race([step(), sleep(12_000).then(() => 'timeout')])
          if (result === 'timeout') {
            failed.push(`${name}: timeout`)
            continue
          }
          for (const disposable of [result].flat()) {
            disposable.dispose()
          }
        } catch (error) {
          failed.push(`${name}: ${error}`)
        }
      }
      await sleep(300)
      // the terminal of a failed task stays open
      for (const id of ['terminal.killAll', 'closePanel', 'closeAllEditors']) {
        current = id
        await ignore(execute(`workbench.action.${id}`))
      }
      await ignore(execute('notifications.clearAll'))
      clearTimeout(watchdog)
      if (failed.length > 0) {
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode(failed.join('\n')))
      }
      void vscode.window.showInformationMessage(failed.length > 0 ? 'Api Errors: failed' : 'Api Errors: complete')
    }),
  )
  void vscode.window.showInformationMessage('Api Errors: ready')
}
