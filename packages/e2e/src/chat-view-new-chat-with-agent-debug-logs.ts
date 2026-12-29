import type { TestContext } from '../types.ts'

export const skip = 1

const newChat = async ({ Notification, QuickPick }: Pick<TestContext, 'Notification' | 'QuickPick'>): Promise<void> => {
  await QuickPick.executeCommand('New Local Chat: Run')
  await Notification.shouldHaveItem('New Local Chat: complete')
  await Notification.closeAll({ force: true })
}

export const setup = async ({ ChatEditor, Editor, Extensions, Notification, QuickPick, SideBar }: TestContext): Promise<void> => {
  await SideBar.hide()
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'New Local Chat',
    path: 'packages/e2e/fixtures/sample.chat-new-local-chat',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await newChat({ Notification, QuickPick })
  // the agent debug logs stay open and list the chat sessions
  await ChatEditor.openAgentDebugLogs()
}

export const run = async ({ ChatEditor, Notification, QuickPick }: TestContext): Promise<void> => {
  await newChat({ Notification, QuickPick })
  await ChatEditor.shouldBeVisibleInSecondarySideBar()
}
