import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Terminal.killAll()
  await Workspace.setFiles([{ content: `PS1='$ '\n`, name: '.bashrc' }])
  await Workspace.updateWorkspaceSettings({
    'chat.allowAnonymousAccess': false, // no anonymous token from GitHub
    'terminal.integrated.defaultProfile.linux': 'plain',
    // The home folder of the shell is the workspace, so that the shell uses the .bashrc from above.
    'terminal.integrated.profiles.linux': {
      plain: { env: { HOME: '${workspaceFolder}' }, path: '/bin/bash' },
    },
    'terminal.integrated.shellIntegration.enabled': true,
  })
  // VS Code disables the Copilot extension in a new profile. It works without an account here.
  await QuickPick.executeCommand('Extensions: Enable All Extensions')
  await Extensions.show()
  await Extensions.search('@builtin GitHub Copilot')
  await Extensions.first.shouldBe('GitHub Copilot')
  await Extensions.first.shouldHaveActivationTime()
  await SideBar.hide()
  await Terminal.showWithShellIntegration()
  await Terminal.killAll()
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.showWithShellIntegration()
  await Terminal.execute('seq 5')
  await Terminal.shouldHaveSuccessDecoration()
  await Terminal.killAll()
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
