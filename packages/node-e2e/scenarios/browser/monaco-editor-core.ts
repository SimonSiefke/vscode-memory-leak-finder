import type { Scenario } from '../../src/types.ts'
import { createContainer, packages, setupPage, text } from './shared/monaco.ts'
import { element, frame, task, until } from './shared/ui.ts'

export { packages }
let monaco: any
let longLived: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  setupPage()
  monaco = await importPackage('monaco-editor')
}

// Created on first use, so that the group of a scenario doesn't influence what the others measure.
const getLongLived = () => {
  // An editor disposes a model that it created itself when it gets another one.
  longLived ??= monaco.editor.create(createContainer(), { model: createModel() })
  if (longLived.getValue() !== text) longLived.setValue(text)
  return longLived
}

const withEditor = async (options: object, use: (editor: any, container: HTMLElement) => unknown = frame) => {
  const container = createContainer()
  const editor = monaco.editor.create(container, { value: text, ...options })
  editor.onDidChangeModelContent(() => {})
  await use(editor, container)
  editor.dispose()
  container.remove()
}

const createModel = (language = 'plaintext', uri?: string) => {
  const model = monaco.editor.createModel(text, language, uri && monaco.Uri.parse(uri))
  model.onDidChangeContent(() => {})
  return model
}

const rendered = (container: HTMLElement) => until(() => container.querySelector('.view-line'))

const editorOptions: Record<string, object> = {
  default: {},
  'automatic-layout': { automaticLayout: true },
  javascript: { language: 'javascript' },
  json: { language: 'json', value: '{ "a": 1 }' },
  css: { language: 'css', value: 'a { color: red }' },
  html: { language: 'html', value: '<a href="#">a</a>' },
  markdown: { language: 'markdown', value: '# Title' },
  'minimap-sticky-scroll': { minimap: { enabled: true }, stickyScroll: { enabled: true } },
  'word-wrap-advanced': { wordWrap: 'on', wrappingStrategy: 'advanced' },
  'overflow-widgets-fixed': { fixedOverflowWidgets: true },
  accessibility: { accessibilitySupport: 'on' },
  'edit-context': { editContext: true },
  textarea: { editContext: false },
  placeholder: { value: '', placeholder: 'Type' },
  'read-only': { readOnly: true, domReadOnly: true },
  'drop-into-editor': { dropIntoEditor: { enabled: true }, dragAndDrop: true },
}

const onEditor: Record<string, (editor: any, container: HTMLElement) => unknown> = {
  decorations: async (editor) => {
    const collection = editor.createDecorationsCollection([
      { range: new monaco.Range(1, 1, 1, 5), options: { inlineClassName: 'a', hoverMessage: { value: 'x' }, glyphMarginClassName: 'b' } },
    ])
    const listener = collection.onDidChange(() => {})
    collection.set([
      { range: new monaco.Range(2, 1, 2, 5), options: { isWholeLine: true, className: 'c', minimap: { color: 'red', position: 1 } } },
    ])
    await frame()
    listener.dispose()
    collection.clear()
  },
  'decorations-injected-text': async (editor) => {
    const collection = editor.createDecorationsCollection([
      { range: new monaco.Range(1, 1, 1, 5), options: { after: { content: 'after', attachedData: () => {} }, showIfCollapsed: true } },
    ])
    await frame()
    collection.clear()
  },
  'delta-decorations': async (editor) => {
    const ids = editor.deltaDecorations([], [{ range: new monaco.Range(1, 1, 1, 5), options: { inlineClassName: 'a' } }])
    await frame()
    editor.deltaDecorations(ids, [])
  },
  'view-zones': async (editor) => {
    let id: string
    editor.changeViewZones((accessor: any) => {
      const domNode = document.createElement('div')
      domNode.onclick = () => {}
      id = accessor.addZone({ afterLineNumber: 1, heightInLines: 2, domNode, onDomNodeTop: () => {} })
    })
    await frame()
    editor.changeViewZones((accessor: any) => accessor.removeZone(id))
  },
  'content-widget': async (editor) => {
    const domNode = document.createElement('div')
    const widget = {
      getId: () => 'content',
      getDomNode: () => domNode,
      getPosition: () => ({ position: { lineNumber: 1, column: 1 }, preference: [1] }),
    }
    editor.addContentWidget(widget)
    editor.layoutContentWidget(widget)
    await frame()
    editor.removeContentWidget(widget)
  },
  'overlay-widget': async (editor) => {
    const domNode = document.createElement('div')
    const widget = { getId: () => 'overlay', getDomNode: () => domNode, getPosition: () => ({ preference: 0 }) }
    editor.addOverlayWidget(widget)
    await frame()
    editor.removeOverlayWidget(widget)
  },
  'glyph-margin-widget': async (editor) => {
    const domNode = document.createElement('div')
    const widget = {
      getId: () => 'glyph',
      getDomNode: () => domNode,
      getPosition: () => ({ lane: 2, zIndex: 1, range: new monaco.Range(1, 1, 1, 1) }),
    }
    editor.addGlyphMarginWidget(widget)
    await frame()
    editor.removeGlyphMarginWidget(widget)
  },
  'context-key': (editor) => {
    const key = editor.createContextKey('e2eKey', false)
    key.set(true)
    key.reset()
  },
  action: async (editor) => {
    const action = editor.addAction({
      id: 'e2e-action',
      label: 'Action',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK],
      contextMenuGroupId: 'navigation',
      run: () => {},
    })
    await editor.getAction('e2e-action').run()
    action.dispose()
  },
  'event-listeners': (editor) => {
    const listeners = [
      'onDidChangeCursorPosition',
      'onDidScrollChange',
      'onKeyDown',
      'onMouseMove',
      'onDidLayoutChange',
      'onDidDispose',
    ].map((name) => editor[name](() => {}))
    editor.setPosition({ lineNumber: 2, column: 1 })
    for (const listener of listeners) listener.dispose()
  },
  'edits-undo': (editor) => {
    editor.executeEdits('e2e', [{ range: new monaco.Range(1, 1, 1, 1), text: 'x' }])
    editor.pushUndoStop()
    editor.trigger('e2e', 'undo', {})
  },
  'view-state': (editor) => editor.restoreViewState(editor.saveViewState()),
  'update-options': async (editor) => {
    editor.updateOptions({ wordWrap: 'on', minimap: { enabled: false }, lineNumbers: 'relative' })
    await frame()
    editor.updateOptions({ wordWrap: 'off', minimap: { enabled: true }, lineNumbers: 'on' })
  },
  'switch-model': async (editor) => {
    const previous = editor.getModel()
    const model = createModel('javascript')
    editor.setModel(model)
    await frame()
    editor.setModel(previous)
    model.dispose()
  },
  'dispose-attached-model': async (editor) => {
    const previous = editor.getModel()
    const model = createModel()
    editor.setModel(model)
    await frame()
    model.dispose()
    editor.setModel(previous)
  },
  'model-markers': async (editor) => {
    const model = editor.getModel()
    monaco.editor.setModelMarkers(model, 'e2e', [
      { severity: 8, message: 'x', startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 4 },
    ])
    await frame()
    monaco.editor.setModelMarkers(model, 'e2e', [])
  },
  'switch-language': async (editor) => {
    monaco.editor.setModelLanguage(editor.getModel(), 'javascript')
    await frame()
    monaco.editor.setModelLanguage(editor.getModel(), 'plaintext')
  },
  'layout-and-scroll': async (editor) => {
    editor.layout({ width: 300, height: 100 })
    editor.setScrollTop(50)
    editor.revealLineInCenter(5, 0)
    await frame()
    editor.layout({ width: 600, height: 300 })
  },
}

export const scenarios: Record<string, Scenario> = {
  'editor-dispose-at-once': { run: () => withEditor({}, () => {}) },
  'editor-container-removed-first': {
    run: () =>
      withEditor({ automaticLayout: true }, async (_, container) => {
        container.remove()
        await frame()
      }),
  },
  'editor-in-shadow-dom': {
    run: async () => {
      const host = element()
      const container = document.createElement('div')
      container.style.cssText = 'width:300px;height:100px'
      host.attachShadow({ mode: 'open' }).append(container)
      const editor = monaco.editor.create(container, { value: text, useShadowDOM: true })
      editor.focus()
      await frame()
      editor.dispose()
      host.remove()
    },
  },
  'editor-shared-model': {
    run: async () => {
      const model = createModel('javascript')
      const containers = [createContainer(), createContainer()]
      const editors = containers.map((container) => monaco.editor.create(container, { model }))
      await frame()
      for (const editor of editors) editor.dispose()
      model.dispose()
      for (const container of containers) container.remove()
    },
  },
  'editor-on-long-lived-model': {
    run: async () => {
      sharedModel ??= createModel()
      const container = createContainer()
      const editor = monaco.editor.create(container, { model: sharedModel })
      editor.createDecorationsCollection([{ range: new monaco.Range(1, 1, 1, 5), options: { className: 'x' } }])
      await rendered(container)
      editor.dispose()
      container.remove()
    },
  },
  'editor-override-services': {
    run: async () => {
      const container = createContainer()
      const editor = monaco.editor.create(container, { value: text }, { e2eService: { value: () => {} } })
      await frame()
      editor.dispose()
      container.remove()
    },
  },
  'model-create-dispose': { run: () => createModel().dispose() },
  'model-with-uri': { run: () => createModel('javascript', 'file:///same.js').dispose() },
  'model-with-new-uri': { run: () => createModel('javascript', `file:///${uris++}.js`).dispose() },
  'model-edit-undo-dispose': {
    run: () => {
      const model = createModel()
      model.pushEditOperations([], [{ range: new monaco.Range(1, 1, 1, 1), text: 'x' }], () => null)
      model.pushStackElement()
      model.undo()
      model.redo()
      model.dispose()
    },
  },
  // Grows until 20 MB, because the undo history of closed files is kept.
  'model-with-new-uri-edited': {
    run: () => {
      const model = createModel('plaintext', `file:///edited-${uris++}.txt`)
      model.pushEditOperations([], [{ range: new monaco.Range(1, 1, 1, 1), text: 'x' }], () => null)
      model.dispose()
    },
  },
  'model-markers-dispose': {
    run: async () => {
      const model = createModel()
      monaco.editor.setModelMarkers(model, 'e2e', [
        { severity: 8, message: 'x', startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 4 },
      ])
      await task()
      model.dispose()
    },
  },
  'model-markers-removed-by-owner': {
    run: async () => {
      const model = createModel()
      monaco.editor.setModelMarkers(model, 'e2e', [
        { severity: 8, message: 'x', startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 4 },
      ])
      monaco.editor.removeAllMarkers('e2e')
      model.dispose()
      await task()
    },
  },
  'model-find-and-tokenize': {
    run: async () => {
      const model = createModel('javascript')
      model.findMatches('first', true, false, false, null, true)
      model.getWordAtPosition({ lineNumber: 1, column: 3 })
      await monaco.editor.tokenize(text, 'javascript')
      model.dispose()
    },
  },
  'colorize-text': { run: () => monaco.editor.colorize(text, 'javascript', {}) },
  'colorize-element': {
    run: async () => {
      const node = element('pre')
      node.textContent = text
      node.onclick = () => {}
      await monaco.editor.colorizeElement(node, { mimeType: 'text/javascript', theme: 'vs' })
      node.remove()
    },
  },
  'theme-switch': {
    run: async () => {
      getLongLived()
      monaco.editor.defineTheme('e2e', { base: 'vs-dark', inherit: true, rules: [{ token: 'keyword', foreground: 'ff0000' }], colors: {} })
      monaco.editor.setTheme('e2e')
      await frame()
      monaco.editor.setTheme('vs')
    },
  },
  'global-command-and-keybinding': {
    run: () => {
      const disposables = [
        monaco.editor.addCommand({ id: 'e2e-command', run: () => {} }),
        monaco.editor.addEditorAction({ id: 'e2e-global', label: 'Action', run: () => {}, keybindings: [monaco.KeyCode.F9] }),
        monaco.editor.addKeybindingRule({ keybinding: monaco.KeyCode.F8, command: 'e2e-command' }),
        monaco.editor.registerCommand('e2e-registered', () => {}),
        monaco.editor.registerLinkOpener({ open: () => false }),
        monaco.editor.registerEditorOpener({ openCodeEditor: () => false }),
      ]
      for (const disposable of disposables) disposable.dispose()
    },
  },
  'global-listeners': {
    run: async () => {
      const disposables = [
        monaco.editor.onDidCreateEditor(() => {}),
        monaco.editor.onDidCreateDiffEditor(() => {}),
        monaco.editor.onDidCreateModel(() => {}),
        monaco.editor.onWillDisposeModel(() => {}),
        monaco.editor.onDidChangeModelLanguage(() => {}),
        monaco.editor.onDidChangeMarkers(() => {}),
      ]
      await withEditor({})
      for (const disposable of disposables) disposable.dispose()
    },
  },
  'web-worker': {
    run: async () => {
      const worker = monaco.editor.createWebWorker({
        worker: new Worker(URL.createObjectURL(new Blob(['onmessage = () => {}']))),
        host: {},
      })
      await task()
      worker.dispose()
    },
  },
  'token-provider': {
    run: async () => {
      monaco.languages.register({ id: 'tokens' })
      const disposables = [
        monaco.languages.setMonarchTokensProvider('tokens', { tokenizer: { root: [[/\w+/, 'keyword']] } }),
        monaco.languages.setLanguageConfiguration('tokens', { brackets: [['(', ')']] }),
        monaco.languages.onLanguage('tokens', () => {}),
      ]
      await withEditor({ language: 'tokens' })
      for (const disposable of disposables) disposable.dispose()
    },
  },
}
let uris = 0
let sharedModel: any

for (const [name, options] of Object.entries(editorOptions)) {
  scenarios[`editor-${name}`] = {
    run: () => withEditor(options, async (_, container) => (name === 'placeholder' ? frame() : rendered(container))),
  }
}
for (const [name, use] of Object.entries(onEditor)) {
  scenarios[`long-lived-editor-${name}`] = { run: () => use(getLongLived(), longLived.getContainerDomNode()) }
}

const providers: Record<string, object> = {
  CompletionItem: { provideCompletionItems: () => ({ suggestions: [] }) },
  Hover: { provideHover: () => null },
  SignatureHelp: { provideSignatureHelp: () => null },
  CodeAction: { provideCodeActions: () => ({ actions: [], dispose: () => {} }) },
  CodeLens: { onDidChange: () => ({ dispose: () => {} }), provideCodeLenses: () => ({ lenses: [], dispose: () => {} }) },
  InlayHints: { onDidChangeInlayHints: () => ({ dispose: () => {} }), provideInlayHints: () => ({ hints: [], dispose: () => {} }) },
  FoldingRange: { onDidChange: () => ({ dispose: () => {} }), provideFoldingRanges: () => [] },
  Color: { provideDocumentColors: () => [], provideColorPresentations: () => [] },
  Link: { provideLinks: () => ({ links: [] }) },
  DocumentHighlight: { provideDocumentHighlights: () => [] },
  DocumentSymbol: { provideDocumentSymbols: () => [] },
  LinkedEditingRange: { provideLinkedEditingRanges: () => null },
  DocumentSemanticTokens: {
    onDidChange: () => ({ dispose: () => {} }),
    getLegend: () => ({ tokenTypes: ['x'], tokenModifiers: [] }),
    provideDocumentSemanticTokens: () => ({ data: new Uint32Array() }),
    releaseDocumentSemanticTokens: () => {},
  },
  DocumentRangeSemanticTokens: {
    getLegend: () => ({ tokenTypes: ['x'], tokenModifiers: [] }),
    provideDocumentRangeSemanticTokens: () => ({ data: new Uint32Array() }),
  },
  InlineCompletions: {
    provideInlineCompletions: () => ({ items: [] }),
    disposeInlineCompletions: () => {},
    freeInlineCompletions: () => {},
  },
}
for (const [name, provider] of Object.entries(providers)) {
  scenarios[`provider-${name.replaceAll(/(?!^)[A-Z]/g, '-$&').toLowerCase()}`] = {
    run: async () => {
      getLongLived()
      // New functions per cycle show whether the provider is released.
      const copy = Object.fromEntries(Object.entries(provider).map(([key, value]) => [key, (...args: unknown[]) => value(...args)]))
      const registration = monaco.languages[`register${name}Provider`]('plaintext', copy)
      longLived.setPosition({ lineNumber: 1, column: 2 })
      await frame()
      await task()
      registration.dispose()
      await frame()
    },
  }
}

const createDiff = (options: object = {}) => {
  const container = createContainer()
  const editor = monaco.editor.createDiffEditor(container, { automaticLayout: true, ...options })
  editor.onDidUpdateDiff(() => {})
  return { container, editor }
}
const diffModels = () => ({ original: createModel('javascript'), modified: createModel('javascript') })
const disposeModels = ({ modified, original }: any) => {
  original.dispose()
  modified.dispose()
}

const diffOptions: Record<string, object> = {
  default: {},
  inline: { renderSideBySide: false },
  'hide-unchanged': { hideUnchangedRegions: { enabled: true } },
  'accessible-viewer': { accessibilityVerbose: true, renderGutterMenu: true, experimental: { showMoves: true } },
}
for (const [name, options] of Object.entries(diffOptions)) {
  scenarios[`diff-editor-${name}`] = {
    run: async () => {
      const { container, editor } = createDiff(options)
      const models = diffModels()
      models.modified.setValue(`changed\n${text}`)
      editor.setModel(models)
      await until(() => editor.getLineChanges())
      await frame()
      if (name === 'accessible-viewer') editor.accessibleDiffViewerNext()
      editor.dispose()
      disposeModels(models)
      container.remove()
    },
  }
}
scenarios['diff-editor-dispose-while-computing'] = {
  run: async () => {
    const { container, editor } = createDiff()
    const models = diffModels()
    editor.setModel(models)
    editor.dispose()
    disposeModels(models)
    container.remove()
  },
}
scenarios['diff-editor-custom-provider'] = {
  run: async () => {
    const provider = {
      onDidChange: () => ({ dispose: () => {} }),
      computeDiff: async () => ({ identical: true, quitEarly: false, changes: [], moves: [] }),
    }
    const { container, editor } = createDiff({ diffAlgorithm: provider })
    const models = diffModels()
    editor.setModel(models)
    await until(() => editor.getLineChanges())
    editor.dispose()
    disposeModels(models)
    container.remove()
  },
}
let diff: ReturnType<typeof createDiff> | undefined
scenarios['diff-editor-long-lived-switch-model'] = {
  run: async () => {
    diff ??= createDiff()
    const models = diffModels()
    diff.editor.setModel(models)
    await until(() => diff!.editor.getLineChanges())
    diff.editor.updateOptions({ renderSideBySide: false })
    await frame()
    diff.editor.updateOptions({ renderSideBySide: true })
    diff.editor.setModel(null)
    disposeModels(models)
  },
}
scenarios['diff-editor-long-lived-view-model'] = {
  run: async () => {
    diff ??= createDiff()
    const models = diffModels()
    const viewModel = diff.editor.createViewModel(models)
    await viewModel.waitForDiff()
    diff.editor.setModel(viewModel)
    await frame()
    diff.editor.setModel(null)
    viewModel.dispose()
    disposeModels(models)
  },
}
scenarios['multi-file-diff-editor'] = {
  run: async () => {
    const container = createContainer()
    const editor = monaco.editor.createMultiFileDiffEditor(container, {})
    await frame()
    editor.dispose()
    container.remove()
  },
}
