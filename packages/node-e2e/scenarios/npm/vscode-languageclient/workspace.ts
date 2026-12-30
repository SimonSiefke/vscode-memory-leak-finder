import { registerProvider } from './languages.ts'
import { EventEmitter, values } from './values.ts'

const { Position } = values
const watchers = new Set<object>()

class TextDocument {
  uri: any
  languageId: string
  version = 1
  isClosed = false
  isDirty = false
  isUntitled = false
  eol = 1
  encoding = 'utf8'
  text: string
  constructor(uri: any, languageId: string, text: string) {
    this.uri = uri
    this.languageId = languageId
    this.text = text
  }
  get fileName() {
    return this.uri.fsPath
  }
  get lineCount() {
    return this.text.split('\n').length
  }
  getText() {
    return this.text
  }
  positionAt(offset: number) {
    const lines = this.text.slice(0, offset).split('\n')
    return new Position(lines.length - 1, lines.at(-1)!.length)
  }
}

class FileSystemWatcher {
  create = new EventEmitter()
  change = new EventEmitter()
  remove = new EventEmitter()
  onDidCreate = this.create.event
  onDidChange = this.change.event
  onDidDelete = this.remove.event
  constructor() {
    watchers.add(this)
  }
  dispose() {
    this.create.dispose()
    this.change.dispose()
    this.remove.dispose()
    watchers.delete(this)
  }
}

const eventNames = [
  'onDidChangeConfiguration',
  'onDidChangeNotebookDocument',
  'onDidChangeTextDocument',
  'onDidChangeWorkspaceFolders',
  'onDidCloseNotebookDocument',
  'onDidCloseTextDocument',
  'onDidCreateFiles',
  'onDidDeleteFiles',
  'onDidOpenNotebookDocument',
  'onDidOpenTextDocument',
  'onDidRenameFiles',
  'onDidSaveNotebookDocument',
  'onDidSaveTextDocument',
  'onWillCreateFiles',
  'onWillDeleteFiles',
  'onWillRenameFiles',
  'onWillSaveTextDocument',
] as const

export const createWorkspace = (Uri: any) => {
  const events = Object.fromEntries(eventNames.map((name) => [name, new EventEmitter()])) as Record<
    (typeof eventNames)[number],
    EventEmitter
  >
  const settings = new Map<string, unknown>()
  const workspace = {
    ...Object.fromEntries(eventNames.map((name) => [name, events[name].event])),
    // getters in VS Code as well, so a test cannot replace them with a stubbed function
    get onDidOpenNotebookDocument() {
      return events.onDidOpenNotebookDocument.event
    },
    get onDidCloseNotebookDocument() {
      return events.onDidCloseNotebookDocument.event
    },
    workspaceFolders: [{ uri: Uri.file('/workspace'), name: 'workspace', index: 0 }],
    textDocuments: [] as TextDocument[],
    notebookDocuments: [] as any[],
    fs: { stat: async () => ({ type: 1 }) },
    applyEdit: async () => true,
    createFileSystemWatcher: () => new FileSystemWatcher(),
    getWorkspaceFolder: () => workspace.workspaceFolders[0],
    getConfiguration: (section?: string) => ({
      get: (key: string, fallback?: unknown) => settings.get(section ? `${section}.${key}` : key) ?? fallback,
      has: (key: string) => settings.has(section ? `${section}.${key}` : key),
    }),
    registerTextDocumentContentProvider: (_scheme: string, provider: unknown) => registerProvider(provider),
  }
  return {
    workspace,
    controls: {
      events,
      watchers,
      settings,
      openDocument(path: string, languageId = 'plaintext', text = 'hello') {
        const document = new TextDocument(Uri.file(path), languageId, text)
        workspace.textDocuments = [...workspace.textDocuments, document]
        events.onDidOpenTextDocument.fire(document)
        return document
      },
      changeDocument(document: TextDocument, text: string) {
        const end = document.positionAt(document.text.length)
        const range = new values.Range(new Position(0, 0), end)
        const change = { range, rangeOffset: 0, rangeLength: document.text.length, text }
        document.text = text
        document.version++
        events.onDidChangeTextDocument.fire({ document, contentChanges: [change] })
      },
      saveDocument(document: TextDocument) {
        events.onWillSaveTextDocument.fire({ document, reason: 1, waitUntil() {} })
        events.onDidSaveTextDocument.fire(document)
      },
      closeDocument(document: TextDocument) {
        document.isClosed = true
        workspace.textDocuments = workspace.textDocuments.filter((other) => other !== document)
        events.onDidCloseTextDocument.fire(document)
      },
      changeConfiguration(key: string, value: unknown) {
        settings.set(key, value)
        events.onDidChangeConfiguration.fire({ affectsConfiguration: (section: string) => key.startsWith(section) })
      },
    },
  }
}
