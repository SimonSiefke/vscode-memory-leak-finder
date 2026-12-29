import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ColorPicker, Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    { content: '#ff0000', name: 'colors.txt' },
    { content: JSON.stringify({ 'editor.defaultColorDecorators': 'always' }, null, 2) + '\n', name: '.vscode/settings.json' },
  ])
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('colors.txt')
  await ColorPicker.shouldHaveColorDecoration()
  await Editor.setCursor(1, 3)
}

export const run = async ({ ColorPicker, Editor, Hover }: TestContext): Promise<void> => {
  await Editor.hover(/#ff0000/)
  await ColorPicker.selectNextFormatInHover('rgb(255, 0, 0)')
  await Editor.shouldHaveText('rgb(255, 0, 0)')
  await Hover.hide()
  await Editor.undo()
  await Editor.shouldHaveText('#ff0000')
  // the colors are computed again one second after the change
  await new Promise((resolve) => setTimeout(resolve, 2000))
  await ColorPicker.shouldHaveColorDecoration()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
