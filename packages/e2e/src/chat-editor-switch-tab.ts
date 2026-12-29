import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({
  ChatEditor,
  Editor,
  Extensions,
  Notification,
  QuickPick,
  SideBar,
  Workspace,
}: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'sample', name: 'file.txt' }])
  await Editor.closeAll()
  await Editor.goToFile({
    column: 1,
    file: 'file.txt',
    line: 1,
  })
  await Extensions.add({
    expectedName: 'Chat Participant Hover',
    path: 'packages/e2e/fixtures/sample.chat-participant-hover',
  })
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Chat Participant Hover: Run')
  await ChatEditor.toggleParticipantHover('Helper Participant')
  await Editor.openViaCommand('Chat: Move Chat into Editor Area', '@helper hello')
  await SideBar.hideSecondary()
  await Editor.openViaCommand('View: Open First Editor in Group', 'file.txt')
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.openViaCommand('View: Open Last Editor in Group', '@helper hello')
  await Editor.openViaCommand('View: Open First Editor in Group', 'file.txt')
}
