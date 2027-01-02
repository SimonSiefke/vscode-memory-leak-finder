import { PassThrough } from 'node:stream'

import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-languageserver': '11.0.2' }

let ls: any
let client: any
let server: any
let reused: any

// What an editor creates for each registration and disposes when it is unregistered.
class FileWatcher {
  registration: any
  constructor(registration: any) {
    this.registration = registration
  }
}
const registered = new Map<string, FileWatcher>()

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-languageserver/node')
  ls = module.createConnection ? module : module.default
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  server = ls.createConnection(new ls.StreamMessageReader(toServer), new ls.StreamMessageWriter(toClient))
  server.onInitialize(() => ({ capabilities: {} }))
  server.onRequest('test/sync', () => null)
  server.listen()
  client = ls.createProtocolConnection(new ls.StreamMessageReader(toClient), new ls.StreamMessageWriter(toServer))
  client.onRequest('client/registerCapability', ({ registrations }: any) => {
    for (const registration of registrations) registered.set(registration.id, new FileWatcher(registration))
    return null
  })
  client.onRequest('client/unregisterCapability', ({ unregisterations }: any) => {
    for (const { id } of unregisterations) registered.delete(id)
    return null
  })
  client.listen()
  await client.sendRequest('initialize', { processId: null, rootUri: null, capabilities: {} })
}

const watch = (globPattern: string) => ({ watchers: [{ globPattern }] })
// The server does not wait for the answer when it unregisters.
const unregistered = async () => {
  await client.sendRequest('test/sync')
  await client.sendRequest('test/sync')
}

export const scenarios: Record<string, Scenario> = {
  'bulk-unregistration-same-method': {
    async run() {
      const unregistration = ls.BulkUnregistration.create()
      await server.client.register(unregistration, 'workspace/didChangeWatchedFiles', watch('**/*.ts'))
      await server.client.register(unregistration, 'workspace/didChangeWatchedFiles', watch('**/*.json'))
      unregistration.dispose()
      await unregistered()
    },
  },
  'bulk-unregistration-two-methods': {
    async run() {
      const unregistration = ls.BulkUnregistration.create()
      await server.client.register(unregistration, 'workspace/didChangeWatchedFiles', watch('**/*.ts'))
      await server.client.register(unregistration, 'textDocument/hover', { documentSelector: null })
      unregistration.dispose()
      await unregistered()
    },
  },
  'bulk-unregistration-used-again': {
    setup() {
      reused = ls.BulkUnregistration.create()
    },
    async run() {
      await server.client.register(reused, 'workspace/didChangeWatchedFiles', watch('**/*.ts'))
      reused.dispose()
      await unregistered()
    },
  },
}
