import type { TestContext } from '../types.js'

export const skip = true

export const setup = async ({ Editor, Explorer, MarkdownPreview, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: '# Reload Webviews',
      name: 'a.md',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.shouldHaveItem('a.md')
  await Editor.open('a.md')
  // Images open in a core editor now, so use the markdown preview as the webview to reload.
  await MarkdownPreview.show()
}

export const run = async ({ Editor, MarkdownPreview }: TestContext): Promise<void> => {
  await Editor.reloadWebViews({
    expectViews: [],
  })
  const subFrame = await MarkdownPreview.shouldBeVisible()
  await MarkdownPreview.shouldHaveHeading(subFrame, 'reload-webviews')
}
