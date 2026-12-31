import type { TestContext } from '../types.ts'

export const skip = 1

let index = 0

export const setup = async ({ Editor, Extensions, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Workspace.updateWorkspaceSettings({
    'workbench.editorAssociations': {
      '*.ipynb': 'jupyter-notebook',
    },
  })
  await Extensions.addIfMissing({
    expectedName: 'Chat Notebook Output',
    path: 'packages/e2e/fixtures/sample.chat-open-attached-notebook-output',
  })
  await Notification.waitForItem('Chat Notebook Output: ready')
  await Editor.closeAll()
  await SideBar.hide()
  await Notification.closeAll({ force: true })
}

export const run = async ({ ChatEditor, Editor, Notebook, Notification, QuickPick }: TestContext): Promise<void> => {
  index++
  await QuickPick.executeCommand('Chat Notebook Output: Attach')
  await Notification.waitForItem(`Chat Notebook Output: attached ${index}`, { timeout: 30_000 })
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
  // opens the notebook at the cell with the output
  await ChatEditor.openAttachedNotebookOutput(`notebook-${index}.ipynb`)
  await Notebook.shouldHaveOutput(`output of notebook ${index}\n`)
  await Editor.closeAll()
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.updateWorkspaceSettings({ 'workbench.editorAssociations': undefined })
}
