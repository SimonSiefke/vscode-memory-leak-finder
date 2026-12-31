const vscode = require('vscode')

const debugType = 'failed-launch'

// Like a debugger whose program does not exist: initialize works, launch is rejected.
class FailedLaunchAdapter {
  constructor() {
    this.events = new vscode.EventEmitter()
    this.onDidSendMessage = this.events.event
    this.sequence = 1
  }
  handleMessage(request) {
    if (request.type !== 'request') return
    const response = { seq: this.sequence++, type: 'response', request_seq: request.seq, command: request.command }
    if (request.command === 'launch') {
      // the extension reports the error itself, so no dialog is needed
      this.events.fire({ ...response, success: false, body: { error: { id: 1, format: 'program not found', showUser: false } } })
      return
    }
    this.events.fire({ ...response, success: true, body: {} })
  }
  dispose() {
    this.events.dispose()
  }
}

const run = async () => {
  const started = await vscode.debug.startDebugging(undefined, { name: 'Failed Launch', request: 'launch', type: debugType })
  if (started) {
    void vscode.window.showErrorMessage('Debug Failed Launch: unexpected start')
    return
  }
  void vscode.window.showInformationMessage('Debug Failed Launch: program not found')
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory(debugType, {
      createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new FailedLaunchAdapter()),
    }),
    vscode.commands.registerCommand('debug-failed-launch.run', run),
  )
}
