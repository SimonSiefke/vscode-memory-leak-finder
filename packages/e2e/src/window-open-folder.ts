import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TestContext } from '../types.ts'

const rootPath = join(import.meta.dirname, '..', '..', '..', '.vscode-test-open-folder-workspace')

// Opening the folder that is already open does not reload the window, so
// alternate between two folders.
const folders = [
  { fileName: 'opened-file-a.txt', path: join(rootPath, 'a') },
  { fileName: 'opened-file-b.txt', path: join(rootPath, 'b') },
]

let iteration = 0

export const skip = 1

export const setup = async (): Promise<void> => {
  await rm(rootPath, { force: true, recursive: true })
  for (const folder of folders) {
    await mkdir(folder.path, { recursive: true })
    await writeFile(join(folder.path, folder.fileName), 'content')
  }
}

export const run = async ({ Electron, Explorer, Workbench }: TestContext): Promise<void> => {
  const folder = folders[iteration++ % folders.length]
  await Electron.mockOpenDialog({
    canceled: false,
    filePaths: [folder.path],
  })
  await Workbench.openFolder()
  await Explorer.focus()
  await Explorer.shouldHaveItem(folder.fileName)
}

export const teardown = async (): Promise<void> => {
  await rm(rootPath, { force: true, recursive: true })
}
