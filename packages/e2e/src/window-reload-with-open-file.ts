import type { TestContext } from '../types.ts'

const fileName = 'file.txt'
const fileContent = 'hello from reload test'

export const skip = 1

export const setup = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: fileContent,
      name: fileName,
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.shouldHaveItem(fileName)
  await Editor.open(fileName)
}

export const run = async ({ Editor, Workbench }: TestContext): Promise<void> => {
  await Workbench.reload()
  await Workbench.shouldBeVisible()
  // The window can stay busy for several seconds after a reload, then the idle check times out.
  const maxAttempts = 6
  for (let attempt = 1; ; attempt++) {
    try {
      await Editor.shouldHaveText(fileContent)
      return
    } catch (error) {
      if (attempt === maxAttempts || !String(error).includes('idle call timed out')) {
        throw error
      }
    }
  }
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
