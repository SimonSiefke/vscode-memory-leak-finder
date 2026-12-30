import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'initial text',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.txt')
  await Editor.shouldHaveText('initial text')
  await Editor.splitRight()
  await Editor.focusLeftEditorGroup()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.shouldHaveText('initial text', 'file.txt', 1)
  await Editor.shouldHaveText('initial text', 'file.txt', 2)
  await Editor.type('left ')
  await Editor.shouldHaveText('left initial text', 'file.txt', 1)
  await Editor.shouldHaveText('left initial text', 'file.txt', 2)
  await Editor.focusRightEditorGroup()
  await Editor.type('right ')
  await Editor.shouldHaveText('right left initial text', 'file.txt', 1)
  await Editor.shouldHaveText('right left initial text', 'file.txt', 2)
  await Editor.undo()
  await Editor.undo()
  await Editor.undo()
  await Editor.shouldHaveText('initial text', 'file.txt', 1)
  await Editor.shouldHaveText('initial text', 'file.txt', 2)
  await Editor.saveAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
