import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'const a = 1\nconst b = 2\n',
      name: 'file.js',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.js')
  await Editor.setCursor(1, 1)
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.showConditionalBreakpointWidget()
  await Editor.hideConditionalBreakpointWidget()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
