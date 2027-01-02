import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { expectError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import {
  documentSelector,
  load as loadClient,
  lsp,
  nextState,
  packages,
  removeCellListeners,
  settle,
  shortenDelay,
} from './vscode-languageclient/setup.ts'

export { packages }

export const load = async (importPackage: (name: string) => Promise<any>) => {
  // The client checks 2 seconds after a stop if the process is gone, and holds the process until then.
  shortenDelay(2000, 200)
  await loadClient(importPackage)
}

const module = fileURLToPath(new URL('./vscode-languageclient/serverProcess.ts', import.meta.url))
const errorHandler = { error: () => ({ action: 1 }), closed: () => ({ action: 1, handled: true }) }
const transports: Record<string, () => unknown> = {
  ipc: () => lsp.TransportKind.ipc,
  stdio: () => lsp.TransportKind.stdio,
  pipe: () => lsp.TransportKind.pipe,
  socket: () => ({ kind: lsp.TransportKind.socket, port: 0 }),
}

const createClient = (transport: unknown, args: string[] = []) =>
  removeCellListeners(() => new lsp.LanguageClient('test', 'Test', { module, transport, args }, { documentSelector, errorHandler }))

export const scenarios: Record<string, Scenario> = {}
for (const [name, transport] of Object.entries(transports)) {
  scenarios[`${name}-start-stop`] = {
    async run() {
      const client = createClient(transport())
      await client.start()
      const exited = once(client.serverProcess, 'exit')
      await client.dispose()
      await exited
      // Longer than the check for the process.
      await settle(230)
    },
  }
  scenarios[`${name}-server-killed`] = {
    async run() {
      const client = createClient(transport())
      await client.start()
      const stopped = nextState(client, lsp.State.Stopped)
      const exited = once(client.serverProcess, 'exit')
      client.serverProcess.kill('SIGKILL')
      await Promise.all([stopped, exited])
      await client.dispose()
      client.outputChannel.dispose()
    },
  }
}
for (const name of ['pipe', 'socket']) {
  scenarios[`${name}-server-exits-before-connecting`] = {
    async run() {
      const client = createClient(transports[name](), ['--exit-early'])
      await expectError(() => client.start())
      client.outputChannel.dispose()
    },
  }
}
