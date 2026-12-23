import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.openViaCommand('Preferences: Open Keyboard Shortcuts (JSON)', 'keybindings.json')
  await Editor.close()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
