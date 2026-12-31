const vscode = require('vscode')

const debugType = 'start-and-end'

// A program that starts normally. With exitOnItsOwn it ends by itself, otherwise it runs until it is stopped.
class Adapter {
  constructor() {
    this.events = new vscode.EventEmitter()
    this.onDidSendMessage = this.events.event
    this.sequence = 1
  }
  send(message) {
    this.events.fire({ seq: this.sequence++, ...message })
  }
  handleMessage(request) {
    if (request.type !== 'request') return
    const body = request.command === 'threads' ? { threads: [] } : {}
    this.send({ type: 'response', request_seq: request.seq, command: request.command, success: true, body })
    if (request.command === 'initialize') {
      this.send({ type: 'event', event: 'initialized' })
    }
    if (request.command === 'launch' && request.arguments.exitOnItsOwn) {
      this.timeout = setTimeout(() => this.send({ type: 'event', event: 'terminated' }), 200)
    }
  }
  dispose() {
    clearTimeout(this.timeout)
    this.events.dispose()
  }
}

const runSession = async (name, exitOnItsOwn) => {
  let session
  let listener
  const ended = new Promise((resolve) => {
    listener = vscode.debug.onDidTerminateDebugSession((item) => {
      if (item.name === name) resolve()
    })
  })
  const startListener = vscode.debug.onDidStartDebugSession((item) => {
    if (item.name === name) session = item
  })
  try {
    if (!(await vscode.debug.startDebugging(undefined, { exitOnItsOwn, name, request: 'launch', type: debugType }))) {
      throw new Error(`${name} did not start`)
    }
    if (!exitOnItsOwn) {
      await vscode.debug.stopDebugging(session)
    }
    await ended
  } finally {
    listener.dispose()
    startListener.dispose()
  }
}

const run = async () => {
  try {
    await runSession('Stopped By User', false)
    await runSession('Ends On Its Own', true)
    void vscode.window.showInformationMessage('Debug Start And End: both sessions ended')
  } catch (error) {
    void vscode.window.showErrorMessage(`Debug Start And End: failed ${error}`)
  }
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory(debugType, {
      createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new Adapter()),
    }),
    vscode.commands.registerCommand('debug-start-and-end.run', run),
  )
}
