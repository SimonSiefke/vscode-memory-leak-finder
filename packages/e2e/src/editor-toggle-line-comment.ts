import type { TestContext } from '../types.ts'

export const skip = 1

const content = 'const a = 1\nconst b = 2\n'
const changed = '// const a = 1\nconst b = 2\n'

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content,
      name: 'file.ts',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.ts')
  await Editor.shouldHaveText(content)
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await Editor.setCursor(1, 1)
  await QuickPick.executeCommand('Toggle Line Comment')
  await Editor.shouldHaveText(changed)
  await QuickPick.executeCommand('Toggle Line Comment')
  await Editor.shouldHaveText(content)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
