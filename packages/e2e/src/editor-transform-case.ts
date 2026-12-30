import type { TestContext } from '../types.ts'

export const skip = 1

const content = 'hello world'
const changed = 'HELLO WORLD'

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
  await Editor.selectAll()
  await QuickPick.executeCommand('Transform to Uppercase')
  await Editor.shouldHaveText(changed)
  await QuickPick.executeCommand('Transform to Lowercase')
  await Editor.shouldHaveText(content)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
