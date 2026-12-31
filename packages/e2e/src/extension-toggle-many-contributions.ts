import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, ExtensionDetailView, Extensions, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Many Contributions',
    path: 'packages/e2e/fixtures/sample.many-contributions',
  })
  await Extensions.show()
  await Extensions.search('@installed Many Contributions')
  await Extensions.first.shouldBe('Many Contributions')
  await Extensions.first.click()
  await SideBar.hide()
  await ExtensionDetailView.shouldHaveHeading('Many Contributions')
  await ExtensionDetailView.enableExtension({ force: true })
}

export const run = async ({ ExtensionDetailView }: TestContext): Promise<void> => {
  await ExtensionDetailView.disableExtension()
  await ExtensionDetailView.enableDisabledExtension()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
