import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Panel }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Panel.show()
}

export const run = async ({ Panel }: TestContext): Promise<void> => {
  await Panel.setMaximized(true)
  await Panel.setMaximized(false)
}

export const teardown = async ({ Panel }: TestContext): Promise<void> => {
  await Panel.hide()
}
