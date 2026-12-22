import type { Scenario } from '../../src/types.ts'
import { createContainer, packages, setupPage, text, visible } from './shared/monaco.ts'
import { frame, mouse, press, task, until } from './shared/ui.ts'

export { packages }
let monaco: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  setupPage()
  monaco = await importPackage('monaco-editor')
  monaco.languages.register({ id: 'e2e' })
  registerProviders()
}

const range = (line: number, start = 1, end = 5) => new monaco.Range(line, start, line, end)

// One set of providers for the whole page. They are long-lived in most applications.
const registerProviders = () => {
  const { languages } = monaco
  languages.setLanguageConfiguration('e2e', {
    comments: { lineComment: '//' },
    brackets: [['{', '}']],
    autoClosingPairs: [{ open: '{', close: '}' }],
  })
  languages.registerCompletionItemProvider('e2e', {
    triggerCharacters: ['.'],
    provideCompletionItems: () => ({
      suggestions: ['alpha', 'beta'].map((label) => ({
        label,
        kind: 1,
        insertText: `${label}($1)`,
        insertTextRules: 4,
        documentation: 'Docs',
      })),
      dispose: () => {},
    }),
    resolveCompletionItem: (item: any) => ({ ...item, detail: 'Resolved' }),
  })
  languages.registerHoverProvider('e2e', { provideHover: () => ({ contents: [{ value: '**Hover** `code`' }] }) })
  languages.registerSignatureHelpProvider('e2e', {
    signatureHelpTriggerCharacters: ['('],
    provideSignatureHelp: () => ({
      value: { signatures: [{ label: 'first(a)', parameters: [{ label: 'a' }] }], activeSignature: 0, activeParameter: 0 },
      dispose: () => {},
    }),
  })
  languages.registerCodeActionProvider('e2e', {
    provideCodeActions: () => ({ actions: [{ title: 'Fix it', kind: 'quickfix', isPreferred: true }], dispose: () => {} }),
  })
  languages.registerCodeLensProvider('e2e', {
    provideCodeLenses: () => ({ lenses: [{ range: range(1), command: { id: 'none', title: 'Lens' } }], dispose: () => {} }),
  })
  languages.registerInlayHintsProvider('e2e', {
    provideInlayHints: () => ({ hints: [{ label: 'hint', position: { lineNumber: 1, column: 5 } }], dispose: () => {} }),
  })
  languages.registerInlineCompletionsProvider('e2e', {
    provideInlineCompletions: (_: unknown, position: any) => ({
      items: [
        { insertText: 'inline text', range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column) },
      ],
    }),
    disposeInlineCompletions: () => {},
    freeInlineCompletions: () => {},
  })
  languages.registerRenameProvider('e2e', { provideRenameEdits: () => ({ edits: [] }) })
  const location = (model: any) => [
    { uri: model.uri, range: range(1) },
    { uri: model.uri, range: range(2) },
  ]
  languages.registerDefinitionProvider('e2e', { provideDefinition: location })
  languages.registerReferenceProvider('e2e', { provideReferences: location })
  languages.registerDocumentHighlightProvider('e2e', { provideDocumentHighlights: () => [{ range: range(1) }] })
  languages.registerFoldingRangeProvider('e2e', { provideFoldingRanges: () => [{ start: 1, end: 3 }] })
  languages.registerColorProvider('e2e', {
    provideDocumentColors: () => [{ color: { red: 1, green: 0, blue: 0, alpha: 1 }, range: range(7, 1, 8) }],
    provideColorPresentations: () => [{ label: '#ff0000' }],
  })
  languages.registerLinkProvider('e2e', { provideLinks: () => ({ links: [{ range: range(6), url: 'http://localhost/' }] }) })
  languages.registerDocumentSymbolProvider('e2e', {
    provideDocumentSymbols: () => [{ name: 'first', detail: '', kind: 11, tags: [], range: range(1), selectionRange: range(1) }],
  })
  languages.registerDocumentFormattingEditProvider('e2e', { provideDocumentFormattingEdits: () => [{ range: range(1, 1, 1), text: ' ' }] })
  languages.registerDocumentSemanticTokensProvider('e2e', {
    getLegend: () => ({ tokenTypes: ['keyword'], tokenModifiers: [] }),
    provideDocumentSemanticTokens: () => ({ data: new Uint32Array([0, 0, 5, 0, 0]) }),
    releaseDocumentSemanticTokens: () => {},
  })
  languages.registerLinkedEditingRangeProvider('e2e', { provideLinkedEditingRanges: () => ({ ranges: [range(1), range(2)] }) })
}

// Inlay hints of the last 50 models stay in a cache, which would look like a leak.
const options = {
  language: 'e2e',
  value: text,
  automaticLayout: true,
  inlineSuggest: { enabled: true },
  inlayHints: { enabled: 'off' },
  linkedEditing: true,
}

interface Widget {
  open(editor: any): Promise<unknown>
  close?(editor: any): Promise<unknown>
}

const trigger = (editor: any, id: string, payload: unknown = {}) => editor.trigger('e2e', id, payload)
const hidden = (selector: string) =>
  until(
    () =>
      ![...document.querySelectorAll<HTMLElement>(selector)].some(
        (node) => node.offsetWidth > 0 && node.offsetHeight > 0 && getComputedStyle(node).visibility !== 'hidden',
      ),
  )
const escape = (selector: string, command?: string) => async (editor: any) => {
  if (command) trigger(editor, command)
  else press(document.activeElement ?? editor.getDomNode(), 'Escape', { keyCode: 27 } as KeyboardEventInit)
  await hidden(selector)
}
const opens =
  (id: string, selector: string, lineNumber = 1) =>
  async (editor: any) => {
    editor.setPosition({ lineNumber, column: lineNumber === 1 ? 3 : 1 })
    trigger(editor, id)
    await visible(selector)
  }

const widgets: Record<string, Widget> = {
  suggest: {
    open: opens('editor.action.triggerSuggest', '.suggest-widget.visible'),
    close: escape('.suggest-widget', 'hideSuggestWidget'),
  },
  'suggest-accept-snippet': {
    open: opens('editor.action.triggerSuggest', '.suggest-widget.visible .monaco-list-row', 4),
    close: async (editor) => {
      trigger(editor, 'acceptSelectedSuggestion')
      await until(() => editor.getValue() !== text)
      trigger(editor, 'leaveSnippet')
    },
  },
  hover: { open: opens('editor.action.showHover', '.monaco-hover'), close: escape('.monaco-hover', 'editor.action.hideHover') },
  'parameter-hints': {
    open: opens('editor.action.triggerParameterHints', '.parameter-hints-widget.visible'),
    close: escape('.parameter-hints-widget.visible', 'closeParameterHints'),
  },
  find: {
    open: opens('actions.find', '.find-widget.visible'),
    close: escape('.find-widget.visible', 'closeFindWidget'),
  },
  replace: {
    open: async (editor) => {
      await opens('editor.action.startFindReplaceAction', '.find-widget.visible.replaceToggled')(editor)
      editor.getContribution('editor.contrib.findController').getState().change({ searchString: 'first', replaceString: 'second' }, false)
      await task()
    },
    close: async (editor) => {
      trigger(editor, 'editor.action.replaceAll')
      await until(() => editor.getValue().includes('second'))
    },
  },
  rename: { open: opens('editor.action.rename', '.rename-box'), close: escape('.rename-box', 'cancelRenameInput') },
  'peek-references': {
    open: opens('editor.action.goToReferences', '.zone-widget .reference-zone-widget, .reference-zone-widget'),
    close: escape('.reference-zone-widget', 'closeReferenceSearch'),
  },
  'peek-definition': { open: opens('editor.action.peekDefinition', '.reference-zone-widget') },
  'context-menu': {
    open: async (editor) => {
      trigger(editor, 'editor.action.showContextMenu')
      await until(() => document.querySelector('.shadow-root-host')?.shadowRoot?.querySelector('.monaco-menu'))
    },
  },
  'quick-command': { open: opens('editor.action.quickCommand', '.quick-input-widget'), close: escape('.quick-input-widget') },
  'go-to-line': { open: opens('editor.action.gotoLine', '.quick-input-widget'), close: escape('.quick-input-widget') },
  'go-to-symbol': { open: opens('editor.action.quickOutline', '.quick-input-widget'), close: escape('.quick-input-widget') },
  'inline-completion': {
    open: async (editor) => {
      editor.setPosition({ lineNumber: 4, column: 1 })
      trigger(editor, 'editor.action.inlineSuggest.trigger')
      await until(() => document.querySelector('.ghost-text-decoration, .ghost-text, .ghost-text-decoration-preview'))
    },
    close: async (editor) => {
      trigger(editor, 'editor.action.inlineSuggest.commit')
      await until(() => editor.getValue().includes('inline text'))
    },
  },
  'code-lens': { open: () => until(() => document.querySelector('.codelens-decoration a')) },
  'next-marker': {
    open: async (editor) => {
      monaco.editor.setModelMarkers(editor.getModel(), 'e2e', [
        { severity: 8, message: 'Broken', startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 5 },
      ])
      trigger(editor, 'editor.action.marker.next')
      await visible('.marker-widget')
    },
    close: escape('.marker-widget', 'closeMarkersNavigation'),
  },
  folding: {
    open: async (editor) => {
      await until(() => document.querySelector('.codicon-folding-expanded'))
      trigger(editor, 'editor.foldAll')
      await until(() => document.querySelector('.codicon-folding-collapsed'))
    },
  },
  format: {
    open: async (editor) => {
      await editor.getAction('editor.action.formatDocument').run()
      await until(() => editor.getValue() !== text)
    },
  },
  'mouse-hover-over-marker': {
    open: async (editor) => {
      monaco.editor.setModelMarkers(editor.getModel(), 'e2e', [
        { severity: 8, message: 'Broken', startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 5 },
      ])
      await until(() => document.querySelector('.squiggly-error'))
      trigger(editor, 'editor.action.showHover')
      await visible('.monaco-hover')
    },
  },
  'typing-with-widgets': {
    open: async (editor) => {
      editor.setPosition({ lineNumber: 4, column: 1 })
      editor.trigger('keyboard', 'type', { text: '{' })
      editor.trigger('keyboard', 'type', { text: 'a' })
      await visible('.suggest-widget.visible')
      trigger(editor, 'undo')
      trigger(editor, 'redo')
    },
  },
  'mouse-selection-unmount-while-dragging': {
    open: async (editor) => {
      const lines = editor.getDomNode().querySelector('.view-lines')
      const { left, top } = lines.getBoundingClientRect()
      const at = { clientX: left + 20, clientY: top + 8, buttons: 1, detail: 1 }
      lines.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', ...at }))
      mouse(lines, 'mousedown', at)
      mouse(lines, 'mousemove', { ...at, clientX: left + 60 })
      await task()
    },
  },
  'inspect-tokens': { open: opens('editor.action.inspectTokens', '.tokens-inspect-widget') },
}

const create = (extra: object = {}) => {
  const container = createContainer()
  const editor = monaco.editor.create(container, { ...options, ...extra })
  editor.onDidChangeModelContent(() => {})
  editor.focus()
  return {
    editor,
    dispose: () => {
      editor.dispose()
      container.remove()
    },
  }
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, { close, open }] of Object.entries(widgets)) {
  scenarios[`${name}-dispose-while-open`] = {
    run: async () => {
      const { dispose, editor } = create()
      await open(editor)
      dispose()
      await frame()
    },
  }
  if (!close) continue
  scenarios[`${name}-close-and-dispose`] = {
    run: async () => {
      const { dispose, editor } = create()
      await open(editor)
      await close(editor)
      dispose()
      await frame()
    },
  }
  let shared: ReturnType<typeof create> | undefined
  scenarios[`${name}-long-lived-editor`] = {
    run: async () => {
      shared ??= create()
      shared.editor.getContainerDomNode().style.display = ''
      shared.editor.setValue(text)
      shared.editor.focus()
      await frame()
      await open(shared.editor)
      await close(shared.editor)
      shared.editor.getContainerDomNode().style.display = 'none'
    },
    teardown: () => shared?.dispose(),
  }
}
