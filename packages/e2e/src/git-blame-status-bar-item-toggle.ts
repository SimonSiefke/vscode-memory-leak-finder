import type { TestContext } from '../types.ts'

export const skip = 1

const blameItem = 'vscode.git.git.blame'

export const setup = async ({ ActivityBar, Editor, Git, SourceControl, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: '<h1>hello world</h1>',
      name: 'index.html',
    },
  ])
  await Git.init()
  await Git.add()
  await Git.commit('first commit')
  await ActivityBar.showSourceControl()
  await SourceControl.shouldHaveHistoryItem('first commit')
  await Editor.open('index.html')
  await Editor.shouldHaveText('<h1>hello world</h1>')
  // blame information is not shown while the cursor is at the start of the file
  await Editor.setCursor(1, 5)
  await StatusBar.shouldHaveItem(blameItem, true, { timeout: 20_000 })
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Git: Toggle Git Blame Status Bar Item')
  await StatusBar.shouldHaveItem(blameItem, false, { timeout: 10_000 })
  await QuickPick.executeCommand('Git: Toggle Git Blame Status Bar Item')
  await StatusBar.shouldHaveItem(blameItem, true, { timeout: 10_000 })
}
