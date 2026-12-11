import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import * as Root from '../Root/Root.ts'

export const removeVsCodeGlobalStorage = async () => {
  const workspaceStoragePath = join(Root.root, '.vscode-user-data-dir', 'User', 'globalStorage')
  await rm(workspaceStoragePath, {
    force: true,
    // On Windows a VS Code process that is still shutting down can hold files open (EBUSY)
    maxRetries: 10,
    recursive: true,
    retryDelay: 200,
  })
}
