import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, ExtensionDetailView, Extensions }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Menu Item Without Command',
    path: 'packages/e2e/fixtures/sample.menu-item-without-command',
  })
  await Extensions.addIfMissing({
    expectedName: 'Menu Item With Command',
    path: 'packages/e2e/fixtures/sample.menu-item-with-command',
  })
  await Extensions.show()
  await Extensions.search('@installed Menu Item With Command')
  await Extensions.first.shouldBe('Menu Item With Command')
  await Extensions.first.click()
  await ExtensionDetailView.shouldHaveHeading('Menu Item With Command')
  await ExtensionDetailView.enableExtension({ force: true })
}

export const run = async ({ ExtensionDetailView }: TestContext): Promise<void> => {
  await ExtensionDetailView.disableExtension()
  await ExtensionDetailView.enableDisabledExtension()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
