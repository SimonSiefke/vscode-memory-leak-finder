const vscode = require('vscode')

const debugType = 'hover-links'
const pausedLine = 12
const values = {
  alphaUrl: "'https://example.com/1'",
  betaUrl: "'https://example.com/2'",
}

// Pauses right after the launch and answers hovers with the values above.
class HoverLinksAdapter {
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
        return { supportsConfigurationDoneRequest: true, supportsEvaluateForHovers: true }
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
        return { scopes: [] }
      case 'evaluate':
        return { result: values[args.expression], type: 'string', variablesReference: 0 }
      default:
        return {}
    }
  }
  handleMessage(request) {
    if (request.type !== 'request') return
    const known = request.command !== 'evaluate' || request.arguments.expression in values
    this.events.fire({
      seq: this.sequence++,
      type: 'response',
      request_seq: request.seq,
      success: known,
      command: request.command,
      body: known ? this.getBody(request) : {},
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
  await vscode.debug.startDebugging(folder, { name: 'Hover Links', program, request: 'launch', type: debugType })
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory(debugType, {
      createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new HoverLinksAdapter()),
    }),
    vscode.commands.registerCommand('debug-hover-links.start', start),
  )
}
