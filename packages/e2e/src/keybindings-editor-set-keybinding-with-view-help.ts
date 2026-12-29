import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Extensions, KeyBindingsEditor }: TestContext): Promise<void> => {
  await Extensions.add({
    expectedName: 'View Accessibility Help',
    path: 'packages/e2e/fixtures/sample.view-accessibility-help',
  })
  await KeyBindingsEditor.show()
  await KeyBindingsEditor.searchFor('Copy')
}

export const run = async ({ KeyBindingsEditor }: TestContext): Promise<void> => {
  await KeyBindingsEditor.setKeyBinding('Copy', 'Control+L')
  await KeyBindingsEditor.setKeyBinding('Copy', 'Control+C')
}
