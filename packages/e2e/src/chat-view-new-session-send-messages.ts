import type { TestContext } from '../types.ts'

export const skip = 1

let answered = 0

export const setup = async ({ Editor, Extensions, QuickPick, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Workspace.updateWorkspaceSettings({
    // system notifications stay open until the window gets the focus and hold the chat until then
    'chat.notifyWindowOnResponseReceived': 'off',
  })
  await Extensions.addIfMissing({
    expectedName: 'Chat View New Session Send Messages',
    path: 'packages/e2e/fixtures/sample.chat-view-new-session-send-messages',
  })
  await StatusBar.item('memory-leak-fixtures.chat-view-new-session-send-messages.ready').shouldHaveText('chat ready', { timeout: 60_000 })
  await QuickPick.waitForCommand('Chat View New Session: Open', 60_000)
  await SideBar.hide()
  await Editor.closeAll()
}

export const run = async ({ ChatEditor, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat View New Session: Open')
  await ChatEditor.send({ message: 'hello' })
  // the first message continues in a new session
  await Notification.waitForItem(`Chat View New Session: answered ${++answered} with history 0`, { timeout: 30_000 })
  await Notification.closeAll({ force: true })
  await ChatEditor.send({ message: 'again' })
  // the session still has the first message and its answer
  await Notification.waitForItem(`Chat View New Session: answered ${++answered} with history 2`, { timeout: 30_000 })
  await Notification.closeAll({ force: true })
}
