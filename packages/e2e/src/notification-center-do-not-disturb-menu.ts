import type { TestContext } from '../types.ts'

export const skip = 1

// the menu shows ten sources, more than that add an entry for the remaining ones
const paths = [
  'packages/e2e/fixtures/sample.notification-source-a',
  'packages/e2e/fixtures/sample.notification-source-b',
  'packages/e2e/fixtures/sample.notification-source-c',
  'packages/e2e/fixtures/sample.notification-source-d',
  'packages/e2e/fixtures/sample.notification-source-e',
  'packages/e2e/fixtures/sample.notification-source-f',
  'packages/e2e/fixtures/sample.notification-source-g',
  'packages/e2e/fixtures/sample.notification-source-h',
  'packages/e2e/fixtures/sample.notification-source-i',
  'packages/e2e/fixtures/sample.notification-source-j',
  'packages/e2e/fixtures/sample.notification-source-k',
]

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  for (const path of paths) {
    const letter = path.at(-1)?.toUpperCase()
    await Extensions.addIfMissing({ expectedName: `Notification Source ${letter}`, path })
  }
  await Editor.closeAll()
  // each extension shows a message when it starts
  await Notification.showCenterWithCount(paths.length)
}

export const run = async ({ ContextMenu, Notification }: TestContext): Promise<void> => {
  await Notification.openDoNotDisturbMenu()
  await ContextMenu.shouldHaveItem('More…')
  await ContextMenu.close()
}

export const teardown = async ({ Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
}
