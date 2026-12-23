import type { TestContext } from '../types.ts'

export const skip = 1

const content = 'first\nsecond\nthird'
const changed = 'second\nfirst\nthird'

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content,
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.txt')
  await Editor.shouldHaveText(content)
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await Editor.setCursor(1, 1)
  await QuickPick.executeCommand('Move Line Down')
  await Editor.shouldHaveText(changed)
  await QuickPick.executeCommand('Move Line Up')
  await Editor.shouldHaveText(content)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
