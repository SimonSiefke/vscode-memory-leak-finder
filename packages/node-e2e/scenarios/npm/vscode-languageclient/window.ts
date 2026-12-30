import { EventEmitter, TabInputText, createToken, values } from './values.ts'

const outputChannels = new Set<object>()

class LogOutputChannel {
  logLevel = values.LogLevel.Info
  name: string
  private emitter = new EventEmitter()
  onDidChangeLogLevel = this.emitter.event
  constructor(name: string) {
    this.name = name
    outputChannels.add(this)
  }
  appendLine() {}
  trace() {}
  debug() {}
  info() {}
  warn() {}
  error() {}
  show() {}
  dispose() {
    this.emitter.dispose()
    outputChannels.delete(this)
  }
}

export const createWindow = () => {
  const activeEditor = new EventEmitter()
  const visibleEditors = new EventEmitter()
  const changeTabs = new EventEmitter()
  const group: { tabs: any[] } = { tabs: [] }
  const message = async () => undefined
  const window = {
    activeTextEditor: undefined as any,
    visibleTextEditors: [] as any[],
    // VS Code freezes this object too.
    tabGroups: Object.freeze({ all: [group], onDidChangeTabs: changeTabs.event }),
    onDidChangeActiveTextEditor: activeEditor.event,
    onDidChangeVisibleTextEditors: visibleEditors.event,
    createOutputChannel: (name: string) => new LogOutputChannel(name),
    showErrorMessage: message,
    showInformationMessage: message,
    showWarningMessage: message,
    showTextDocument: message,
    async withProgress(_options: unknown, task: (progress: object, token: unknown) => Promise<unknown>) {
      return task({ report() {} }, createToken().token)
    },
  }
  return {
    window,
    controls: {
      outputChannels,
      windowEvents: { activeEditor, visibleEditors, changeTabs },
      openTab(uri: unknown) {
        const tab = { input: new TabInputText(uri) }
        group.tabs.push(tab)
        changeTabs.fire({ opened: [tab], closed: [], changed: [] })
      },
      closeTab(uri: unknown) {
        const index = group.tabs.findIndex(({ input }) => String(input.uri) === String(uri))
        const closed = group.tabs.splice(index, 1)
        changeTabs.fire({ opened: [], closed, changed: [] })
      },
      setActiveDocument(document: unknown) {
        window.activeTextEditor = document && { document }
        activeEditor.fire(window.activeTextEditor)
      },
    },
  }
}
