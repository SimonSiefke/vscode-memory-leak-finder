import type { TestContext } from '../types.ts'

export const skip = 1

const prefix = 'Workspace Edit Missing File'

let count = 0

export const setup = async ({ Editor, Explorer, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  count = 0
  await Workspace.setFiles(
    Array.from({ length: 40 }, (_, index) => ({
      content: `file ${index + 1}\n`,
      name: `file-${index + 1}.txt`,
    })),
  )
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('file-1.txt')
  await Extensions.add({
    expectedName: prefix,
    path: 'packages/e2e/fixtures/sample.workspace-edit-missing-file',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  count++
  await QuickPick.executeCommand(`${prefix}: Apply`)
  await Notification.shouldHaveItem(`${prefix}: edit ${count} not applied`)
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
}
