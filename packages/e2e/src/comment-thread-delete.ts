import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: `const value = 1
const other = 2
console.log(value + other)
`,
      name: 'file.js',
    },
  ])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Comment Thread Delete',
    path: 'packages/e2e/fixtures/sample.comment-thread-delete',
  })
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await Editor.open('file.js')
}

export const run = async ({ Comments, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Comment Thread Delete: Add')
  await Comments.shouldBeVisible()
  await QuickPick.executeCommand('Comment Thread Delete: Delete')
  await Comments.shouldBeHidden()
}
