import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: 'line 1\nline 2\nline 3\n',
      name: 'file.txt',
    },
  ])
  await Extensions.add({
    expectedName: 'Chat Pending Edits',
    path: 'packages/e2e/fixtures/sample.chat-pending-edits',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Editor.open('file.txt')
  // the edits stay undecided during the whole test
  await QuickPick.executeCommand('Chat Pending Edits: Run')
  await Notification.shouldHaveItem('Chat Pending Edits: complete')
  await Notification.closeAll({ force: true })
  await Editor.shouldHavePendingChatEdits()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.splitRight()
  await Editor.shouldHaveEditorGroupCount(2)
  await Editor.closeActiveEditorGroup()
  await Editor.shouldHaveEditorGroupCount(1)
}
