import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, ExtensionDetailView, Extensions, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.show()
  await Extensions.search('@builtin .ipynb Support')
  await Extensions.first.shouldBe('.ipynb Support')
  await Extensions.first.click()
  await SideBar.hide()
  await ExtensionDetailView.shouldHaveHeading('.ipynb Support')
  await ExtensionDetailView.enableExtension({ force: true })
}

export const run = async ({ ExtensionDetailView }: TestContext): Promise<void> => {
  await ExtensionDetailView.disableExtension()
  await ExtensionDetailView.enableDisabledExtension()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
