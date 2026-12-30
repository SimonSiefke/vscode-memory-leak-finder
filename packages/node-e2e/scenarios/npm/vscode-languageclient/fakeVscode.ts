import { registerHooks } from 'node:module'
import { diagnosticCollections, languages, registrations } from './languages.ts'
import { EventEmitter, createToken, values } from './values.ts'
import { createWindow } from './window.ts'
import { createWorkspace } from './workspace.ts'

/**
 * A small `vscode` module that behaves like the API of the editor: events keep their listeners until the returned
 * disposable is disposed, and everything that is registered or created stays until it is disposed.
 */
export const createFakeVscode = (Uri: any) => {
  const { window, controls: windowControls } = createWindow()
  const { workspace, controls: workspaceControls } = createWorkspace(Uri)
  const commandHandlers = new Map<string, unknown>()
  const commands = {
    registerCommand(name: string, handler: unknown) {
      if (commandHandlers.has(name)) throw new Error(`command '${name}' already exists`)
      commandHandlers.set(name, handler)
      return new values.Disposable(() => commandHandlers.delete(name))
    },
  }
  const vscode = {
    ...values,
    Uri,
    version: '1.106.0',
    env: { appName: 'fake', language: 'en', openExternal: async () => true },
    commands,
    languages,
    window,
    workspace,
  }
  return {
    vscode,
    controls: { ...windowControls, ...workspaceControls, commandHandlers, diagnosticCollections, registrations, createToken, EventEmitter },
  }
}

export type FakeVscode = ReturnType<typeof createFakeVscode>

/** The extension host provides `vscode` in the same way: it is not a file that could be installed. */
export const installFakeVscode = (fake: FakeVscode): void => {
  const holder = Symbol.for('fake-vscode')
  ;(globalThis as any)[holder] = fake
  registerHooks({
    resolve: (specifier, context, next) =>
      specifier === 'vscode' ? { url: 'fake-vscode:vscode', format: 'commonjs', shortCircuit: true } : next(specifier, context),
    load: (url, context, next) =>
      url === 'fake-vscode:vscode'
        ? { format: 'commonjs', shortCircuit: true, source: `module.exports = globalThis[Symbol.for('fake-vscode')].vscode` }
        : next(url, context),
  })
}
