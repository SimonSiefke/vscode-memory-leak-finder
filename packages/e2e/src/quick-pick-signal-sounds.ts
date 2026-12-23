import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.showPicker('Help: List Signal Sounds', 'Breakpoint on Line')
  await QuickPick.hide()
}
