import type { Scenario } from '../../src/types.ts'
import { create, documentSelector, fullSync, load, packages } from './vscode-languageclient/setup.ts'

export { load, packages }

let shared: ReturnType<typeof create>
const setup = async () => {
  if (shared) return
  shared = create({ capabilities: fullSync })
  await shared.client.start()
}

const register = (id: string, method: string, registerOptions: object) =>
  shared.server.connection.sendRequest('client/registerCapability', { registrations: [{ id, method, registerOptions }] })
const unregister = (id: string, method: string) =>
  shared.server.connection.sendRequest('client/unregisterCapability', { unregisterations: [{ id, method }] })

const features: Record<string, [method: string, options: object]> = {
  hover: ['textDocument/hover', { documentSelector }],
  'workspace-symbol': ['workspace/symbol', {}],
  configuration: ['workspace/didChangeConfiguration', {}],
  'workspace-folders': ['workspace/didChangeWorkspaceFolders', {}],
  notebook: ['notebookDocument/sync', { notebookSelector: [{ cells: [{ language: 'plaintext' }] }] }],
  'text-document-content': ['workspace/textDocumentContent', { schemes: ['test'] }],
}

const glob = (pattern: string) => ({ filters: [{ pattern: { glob: pattern } }] })

export const scenarios: Record<string, Scenario> = {
  'file-operations-and-watchers': {
    setup,
    async run() {
      const { connection } = shared.server
      const registrations = [
        { id: 'a', method: 'workspace/didRenameFiles', registerOptions: glob('**/*.ts') },
        { id: 'b', method: 'workspace/didRenameFiles', registerOptions: glob('**/*.js') },
        { id: 'c', method: 'workspace/willDeleteFiles', registerOptions: glob('**/*') },
        {
          id: 'd',
          method: 'workspace/didChangeWatchedFiles',
          registerOptions: { watchers: [{ globPattern: '**/*.ts' }, { globPattern: '**/*.js' }] },
        },
        { id: 'e', method: 'workspace/didChangeWatchedFiles', registerOptions: { watchers: [{ globPattern: '**/*' }] } },
      ]
      await connection.sendRequest('client/registerCapability', { registrations })
      await connection.sendRequest('client/unregisterCapability', {
        unregisterations: registrations.map(({ id, method }) => ({ id, method })),
      })
    },
  },
}
for (const [name, [method, options]] of Object.entries(features)) {
  scenarios[`${name}-unregister`] = {
    setup,
    async run() {
      await register(name, method, options)
      await unregister(name, method)
    },
  }
  // Some servers register again with the same id when their settings change.
  scenarios[`${name}-same-id`] = { setup, run: () => register(name, method, options) }
}
