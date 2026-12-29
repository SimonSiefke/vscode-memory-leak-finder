import type { TestContext } from '../types.ts'

export const skip = 1

const tasks = {
  tasks: [1, 2, 3].map((index) => ({
    command: 'true',
    icon: { color: 'terminal.ansiGreen', id: 'beaker' },
    label: `task ${index}`,
    problemMatcher: [],
    type: 'shell',
  })),
  version: '2.0.0',
}

export const setup = async ({ ActivityBar, Editor, Explorer, SideBar, Task, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: JSON.stringify(tasks, null, 2) + '\n',
      name: '.vscode/tasks.json',
    },
  ])
  // without the refresh, the new tasks.json is not detected
  await ActivityBar.showExplorer()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('.vscode')
  await SideBar.hide()
  // it can take a moment until the tasks are detected
  const maxTries = 5
  for (let i = 0; i < maxTries; i++) {
    try {
      await Task.openQuickPick({ item: 'beaker  task 1' })
      break
    } catch (error) {
      if (i === maxTries - 1) {
        throw error
      }
      await Task.hideQuickPick()
    }
  }
  await Task.hideQuickPick()
}

export const run = async ({ Task }: TestContext): Promise<void> => {
  await Task.openQuickPick({ item: 'beaker  task 1' })
  await Task.hideQuickPick()
}
