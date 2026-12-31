import type { TestContext } from '../types.ts'

export const skip = 1

// A prompt with shell integration that is drawn again after a resize, like many prompt themes do.
const prompt = String.raw`draw() { printf '\r\033]633;A\007$ \033]633;B\007'; }
trap 'printf "\r"; sleep 0.1; draw' WINCH
draw
while true; do sleep 1 & wait $!; done
`

export const setup = async ({ Editor, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Terminal.killAll()
  await Workspace.setFiles([{ content: prompt, name: 'prompt.sh' }])
  await Workspace.updateWorkspaceSettings({
    'terminal.integrated.defaultProfile.linux': 'prompt',
    'terminal.integrated.profiles.linux': {
      prompt: { args: ['--noprofile', '--norc', '${workspaceFolder}/prompt.sh'], path: '/bin/bash' },
    },
  })
  await SideBar.hide()
  // Nothing is typed, so that the initial hint stays active.
  await Terminal.showWithShellIntegration()
}

export const run = async ({ Panel, Terminal }: TestContext): Promise<void> => {
  await Panel.setMaximized(true)
  await Terminal.shouldHaveInitialHint()
  await Panel.setMaximized(false)
  await Terminal.shouldHaveInitialHint()
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
