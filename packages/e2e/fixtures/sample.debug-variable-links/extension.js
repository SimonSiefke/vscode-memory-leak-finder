const vscode = require('vscode')

const debugType = 'variable-links'
const pausedLine = 12
const values = {
  docsUrl: "'https://example.com/docs'",
}

// Pauses right after the launch and shows the value above in the variables view, with support for ANSI styling like the JavaScript debugger.
class VariableLinksAdapter {
  constructor() {
    this.events = new vscode.EventEmitter()
    this.onDidSendMessage = this.events.event
    this.sequence = 1
    this.program = ''
  }
  event(event, body) {
    this.events.fire({ seq: this.sequence++, type: 'event', event, body })
  }
  getBody(request) {
    const args = request.arguments || {}
    switch (request.command) {
      case 'initialize':
        return { supportsANSIStyling: true, supportsConfigurationDoneRequest: true }
      case 'launch':
        this.program = args.program
        return {}
      case 'setBreakpoints':
        return { breakpoints: [] }
      case 'threads':
        return { threads: [{ id: 1, name: 'Main' }] }
      case 'stackTrace':
        return {
          stackFrames: [{ id: 1, name: '<anonymous>', source: { name: 'index.js', path: this.program }, line: pausedLine, column: 3 }],
          totalFrames: 1,
        }
      case 'scopes':
        return { scopes: [{ name: 'Local', variablesReference: 1, expensive: false }] }
      case 'variables':
        return { variables: Object.entries(values).map(([name, value]) => ({ name, value, variablesReference: 0 })) }
      default:
        return {}
    }
  }
  handleMessage(request) {
    if (request.type !== 'request') return
    this.events.fire({
      seq: this.sequence++,
      type: 'response',
      request_seq: request.seq,
      success: true,
      command: request.command,
      body: this.getBody(request),
    })
    if (request.command === 'initialize') this.event('initialized')
    if (request.command === 'configurationDone') this.event('stopped', { reason: 'breakpoint', threadId: 1, allThreadsStopped: true })
    if (request.command === 'disconnect') this.event('terminated')
  }
  dispose() {
    this.events.dispose()
  }
}

const start = async () => {
  const [folder] = vscode.workspace.workspaceFolders
  const program = vscode.Uri.joinPath(folder.uri, 'index.js').fsPath
  await vscode.debug.startDebugging(folder, { name: 'Variable Links', program, request: 'launch', type: debugType })
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory(debugType, {
      createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new VariableLinksAdapter()),
    }),
    vscode.commands.registerCommand('debug-variable-links.start', start),
  )
}
