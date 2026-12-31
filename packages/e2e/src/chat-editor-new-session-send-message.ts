import type { TestContext } from '../types.ts'

export const skip = 1

let index = 0

export const setup = async ({ Editor, Extensions, QuickPick, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Workspace.updateWorkspaceSettings({
    // system notifications stay open until the window gets the focus and hold the chat until then
    'chat.notifyWindowOnResponseReceived': 'off',
  })
  await Extensions.addIfMissing({
    expectedName: 'Chat New Session Send Message',
    path: 'packages/e2e/fixtures/sample.chat-new-session-send-message',
  })
  await StatusBar.item('memory-leak-fixtures.chat-new-session-send-message.ready').shouldHaveText('chat ready', { timeout: 60_000 })
  await QuickPick.waitForCommand('Chat: New Created Agent Session', 60_000)
  await SideBar.hide()
  await Editor.closeAll()
}

export const run = async ({ ChatEditor, Editor, Notification }: TestContext): Promise<void> => {
  index++
  await Editor.openViaCommand('Chat: New Created Agent Session', 'Created Agent')
  await ChatEditor.send({ message: 'hello' })
  await Notification.waitForItem(`Chat New Session: answered ${index}`, { timeout: 30_000 })
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
