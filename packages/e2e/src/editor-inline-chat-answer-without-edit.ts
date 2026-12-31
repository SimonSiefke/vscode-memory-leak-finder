import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await SideBar.hide()
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: 'line 1\nline 2\nline 3\n',
      name: 'file.txt',
    },
  ])
  await Extensions.add({
    expectedName: 'Inline Chat Answer',
    path: 'packages/e2e/fixtures/sample.inline-chat-answer',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Editor.open('file.txt')
}

export const run = async ({ Editor, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Inline Chat Answer: Run')
  await Notification.shouldHaveItem('Inline Chat Answer: complete')
  await Notification.closeAll({ force: true })
  await Editor.hideInlineChat()
}
