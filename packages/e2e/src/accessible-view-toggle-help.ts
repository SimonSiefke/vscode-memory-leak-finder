import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ AccessibilityHelp, ColorPicker, Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'a { color: red; }', name: 'file.css' }])
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('file.css')
  await Editor.setCursor(1, 6)
  // the hover is only available once the css language server has started
  await Editor.shouldHaveBreadCrumb('a')
  await ColorPicker.shouldHaveColorDecoration()
  await Editor.hover(/color/)
  await AccessibilityHelp.openAccessibleViewForHover()
}

export const run = async ({ AccessibilityHelp }: TestContext): Promise<void> => {
  await AccessibilityHelp.toggleInAccessibleView()
  // content changes of the editor in the accessible view are handled after a delay of 200ms
  await new Promise((resolve) => setTimeout(resolve, 1000))
}

export const teardown = async ({ AccessibilityHelp, Editor }: TestContext): Promise<void> => {
  await AccessibilityHelp.close()
  await Editor.closeAll()
}
