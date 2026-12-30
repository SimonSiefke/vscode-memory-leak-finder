import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, ExtensionDetailView, Extensions, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'View Welcome Content',
    path: 'packages/e2e/fixtures/sample.view-welcome-content',
  })
  await Extensions.show()
  await Extensions.search('@installed View Welcome Content')
  await Extensions.first.shouldBe('View Welcome Content')
  await Extensions.first.click()
  await SideBar.hide()
  await ExtensionDetailView.shouldHaveHeading('View Welcome Content')
  await ExtensionDetailView.enableExtension({ force: true })
}

export const run = async ({ ExtensionDetailView }: TestContext): Promise<void> => {
  await ExtensionDetailView.disableExtension()
  await ExtensionDetailView.enableDisabledExtension()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
