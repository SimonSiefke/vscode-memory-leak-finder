import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Explorer, Panel, SideBar, Task, Terminal, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SideBar.hide()
  await Terminal.killAll()
  await Panel.hide()
  await Workspace.setFiles([
    {
      content: `{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "echo",
      "type": "shell",
      "command": "echo Hello",
      "problemMatcher": [],
      "presentation": {
        "reveal": "always",
        "panel": "shared"
      }
    }
  ]
}`,
      name: '.vscode/tasks.json',
    },
  ])
  await Workspace.updateWorkspaceSettings({
    // the output is only in the DOM without gpu acceleration
    'terminal.integrated.gpuAcceleration': 'off',
  })
  await ActivityBar.showExplorer()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('.vscode')
  await Explorer.refresh()
  await SideBar.hide()
  await Task.openQuickPick({ item: 'echo' })
  await Task.hideQuickPick()
  await Editor.closeAll()
}

export const run = async ({ Task, Terminal }: TestContext): Promise<void> => {
  // a task without a problem matcher has no status icon to wait for
  await Task.run('echo', false)
  await Terminal.shouldContainText('Hello')
  await Task.clear()
}
