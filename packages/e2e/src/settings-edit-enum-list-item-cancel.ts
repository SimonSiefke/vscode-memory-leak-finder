import type { TestContext } from '../types.ts'

export const skip = 1

const name = 'git.branchRandomName.dictionary'

export const setup = async ({ Editor, SettingsEditor }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SettingsEditor.open()
  await SettingsEditor.search({
    resultCount: 1,
    value: `@id:${name}`,
  })
  await SettingsEditor.ensureIdle()
}

export const run = async ({ SettingsEditor }: TestContext): Promise<void> => {
  await SettingsEditor.editItemAndCancel({ name })
}
