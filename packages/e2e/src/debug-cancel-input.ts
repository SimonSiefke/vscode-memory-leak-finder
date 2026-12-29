import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Explorer, Extensions, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'console.log(1)\n',
      name: 'index.js',
    },
    {
      content: JSON.stringify(
        {
          configurations: [
            {
              name: 'Launch',
              program: '${workspaceFolder}/${input:program}',
              request: 'launch',
              type: 'failed-launch',
            },
          ],
          inputs: [
            {
              description: 'Program to debug',
              id: 'program',
              type: 'promptString',
            },
          ],
          version: '0.2.0',
        },
        null,
        2,
      ),
      name: '.vscode/launch.json',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('index.js')
  // contributes a debugger, so that debugging is available
  await Extensions.add({
    expectedName: 'Debug Failed Launch',
    path: 'packages/e2e/fixtures/sample.debug-failed-launch',
  })
  await Editor.closeAll()
  await SideBar.hide()
  // the first start waits for the extensions that are activated by debugging
  await QuickPick.waitForCommand('Debug: Start Debugging', 60_000)
  await QuickPick.executeCommand('Debug Failed Launch: Run')
  await Notification.shouldHaveItem('Debug Failed Launch: program not found')
  await Notification.closeAll({ force: true })
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Debug: Start Debugging', { stayVisible: 'dont-care' })
  await QuickPick.waitForInputVisible()
  await QuickPick.hide()
}
