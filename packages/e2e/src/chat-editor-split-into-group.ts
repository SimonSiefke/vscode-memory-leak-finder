import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ChatEditor, Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
  // the first chat fails when it is opened before the chat provider is registered
  for (let attempt = 1; ; attempt++) {
    try {
      await ChatEditor.open()
      break
    } catch (error) {
      if (attempt === 4) {
        throw error
      }
      await Editor.closeAll()
    }
  }
  await Editor.closeAll()
}

export const run = async ({ ChatEditor, Editor }: TestContext): Promise<void> => {
  await ChatEditor.open()
  await Editor.splitDown({ groupCount: 0, splitInto: true })
  await Editor.closeAll()
}
