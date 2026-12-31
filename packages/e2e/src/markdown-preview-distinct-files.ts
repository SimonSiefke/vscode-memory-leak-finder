import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 30

let index = 0

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles(
    Array.from({ length: fileCount }, (_, i) => ({
      content: `# heading ${i}\n\n[link](./page-${(i + 1) % fileCount}.md)\n\n\`\`\`js\nconst a = ${i}\n\`\`\`\n`,
      name: `page-${i}.md`,
    })),
  )
  await Editor.closeAll()
  await SideBar.hide()
}

export const run = async ({ Editor, MarkdownPreview, QuickPick, WellKnownCommands }: TestContext): Promise<void> => {
  const i = index++
  await Editor.open(`page-${i}.md`)
  await QuickPick.executeCommand(WellKnownCommands.MarkdownOpenPreviewToTheSide)
  const subFrame = await MarkdownPreview.shouldBeVisible()
  await MarkdownPreview.shouldHaveHeading(subFrame, `heading-${i}`)
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
