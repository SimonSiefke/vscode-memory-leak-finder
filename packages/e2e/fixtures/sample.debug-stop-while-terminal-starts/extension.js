const { existsSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const vscode = require('vscode')

const type = 'terminal-stop-test'
const title = 'Debug Stop While Terminal Starts'
const terminalTitle = 'Terminal stop test'

class Adapter {
  constructor(cwd, file) {
    this.cwd = cwd
    this.file = file
    this.events = new vscode.EventEmitter()
    this.onDidSendMessage = this.events.event
    this.sequence = 1
  }
  send(message) {
    this.events.fire({ seq: this.sequence++, ...message })
  }
  handleMessage(message) {
    if (message.type !== 'request') return
    this.send({ type: 'response', request_seq: message.seq, success: true, command: message.command, body: {} })
    if (message.command === 'initialize') {
      this.send({ type: 'event', event: 'initialized' })
    }
    if (message.command === 'launch') {
      this.send({
        type: 'request',
        command: 'runInTerminal',
        arguments: { kind: 'integrated', title: terminalTitle, cwd: this.cwd, args: ['touch', this.file] },
      })
      this.send({ type: 'event', event: 'terminated' })
    }
  }
  dispose() {
    this.events.dispose()
  }
}

const waitFor = async (condition, message) => {
  for (let i = 0; i < 200; i++) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(message)
}

const setup = async () => {
  // The same short prompt on each computer.
  const config = vscode.workspace.getConfiguration('terminal.integrated')
  await config.update('profiles.linux', { 'plain bash': { path: 'bash', args: ['--norc', '--noprofile'] } }, true)
  await config.update('defaultProfile.linux', 'plain bash', true)
}

const run = async () => {
  const folder = vscode.workspace.workspaceFolders[0].uri.fsPath
  const file = 'command-finished'
  rmSync(join(folder, file), { force: true })
  const disposables = []
  try {
    let isTerminated = false
    let isFinishedFirst = false
    disposables.push(
      vscode.debug.registerDebugAdapterDescriptorFactory(type, {
        createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new Adapter(folder, file)),
      }),
      vscode.debug.onDidTerminateDebugSession((session) => {
        if (session.type !== type) return
        isTerminated = true
        isFinishedFirst = existsSync(join(folder, file))
      }),
    )
    await vscode.debug.startDebugging(undefined, { type, name: terminalTitle, request: 'launch', internalConsoleOptions: 'neverOpen' })
    await waitFor(() => isTerminated, 'the session did not end')
    if (isFinishedFirst) throw new Error('the session ended after the command')
    await waitFor(() => existsSync(join(folder, file)), 'the command did not run')
    const terminals = vscode.window.terminals.filter((terminal) => terminal.name === terminalTitle)
    if (terminals.length !== 1) throw new Error(`expected one terminal, got ${terminals.length}`)
    terminals[0].dispose()
    await waitFor(() => !vscode.window.terminals.includes(terminals[0]), 'the terminal did not close')
  } finally {
    vscode.Disposable.from(...disposables).dispose()
    rmSync(join(folder, file), { force: true })
  }
}

exports.activate = (context) => {
  for (const [name, command] of Object.entries({ setup, run })) {
    context.subscriptions.push(
      vscode.commands.registerCommand(`debug-stop-while-terminal-starts.${name}`, async () => {
        await command()
        void vscode.window.showInformationMessage(`${title}: ${name} complete`)
      }),
    )
  }
}
