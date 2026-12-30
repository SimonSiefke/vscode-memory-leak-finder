import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: 'const value = 1\nconsole.log(value)\n', name: 'file.js' },
    { content: '<!doctype html><title>Page</title><h1>Page</h1><button>Click</button><input aria-label="Name">\n', name: 'page.html' },
  ])
  await Workspace.updateWorkspaceSettings({
    // system notifications stay open until the window gets the focus and hold the chat until then
    'chat.notifyWindowOnResponseReceived': 'off',
    'workbench.browser.enableChatTools': true,
  })
  await Extensions.add({
    expectedName: 'Chat More Tools',
    path: 'packages/e2e/fixtures/sample.chat-more-tools',
  })
  await Notification.shouldHaveItem('Chat More Tools: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat More Tools: Run')
  await Notification.waitForItem('Chat More Tools: complete')
  await Notification.closeAll({ force: true })
}
