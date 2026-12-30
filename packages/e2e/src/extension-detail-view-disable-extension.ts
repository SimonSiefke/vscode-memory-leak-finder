import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, ExtensionDetailView, Extensions, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.show()
  await Extensions.search('@builtin HTML Language Features')
  await Extensions.first.shouldBe('HTML Language Features')
  await Extensions.first.click()
  await SideBar.hide()
  await ExtensionDetailView.shouldHaveHeading('HTML Language Features')
  await ExtensionDetailView.shouldHaveTab('Details')
  await ExtensionDetailView.enableExtension({ force: true })
}

export const run = async ({ ExtensionDetailView }: TestContext): Promise<void> => {
  await ExtensionDetailView.disableExtension()

  await ExtensionDetailView.enableDisabledExtension()
}
