import type { TestContext } from '../types.ts'

export const skip = 1

const fileName = 'page.md'

let index = 0

const getContent = (name: string): string => {
  return `# ${name}

![image](data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMCIgaGVpZ2h0PSIxMCIvPg==)

[link](#${name})

\`\`\`js
const value = '${name}'
\`\`\`

\`\`\`mermaid
graph TD
${name} --> B
\`\`\`
`
}

export const setup = async ({ Editor, MarkdownPreview, QuickPick, WellKnownCommands, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles([
    {
      content: getContent('start'),
      name: fileName,
    },
  ])
  await Editor.closeAll()
  await Editor.open(fileName)
  await QuickPick.executeCommand(WellKnownCommands.MarkdownOpenPreviewToTheSide)
  const preview = await MarkdownPreview.shouldBeVisible()
  await MarkdownPreview.shouldHaveHeading(preview, 'start')
}

export const run = async ({ MarkdownPreview, Workspace }: TestContext): Promise<void> => {
  const name = `change-${index++}`
  // Another program changes the file, so the open preview shows the new content.
  await Workspace.writeFile(fileName, getContent(name))
  const preview = await MarkdownPreview.shouldBeVisible()
  await MarkdownPreview.shouldHaveHeading(preview, name)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
