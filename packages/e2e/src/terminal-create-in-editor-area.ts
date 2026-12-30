import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Editor.closeAll()
}

export const run = async ({ Editor, Terminal }: TestContext): Promise<void> => {
  await Terminal.createInEditorArea()
  await Terminal.shouldHaveEditorTerminalCount(1)
  await Editor.close()
  await Terminal.shouldHaveEditorTerminalCount(0)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
