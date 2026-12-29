import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ChatEditor, Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Chat Participant Hover',
    path: 'packages/e2e/fixtures/sample.chat-participant-hover',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Chat Participant Hover: Run')
  await ChatEditor.toggleParticipantHover('Helper Participant')
}

export const run = async ({ ChatEditor }: TestContext): Promise<void> => {
  await ChatEditor.toggleParticipantHover('Helper Participant')
}
