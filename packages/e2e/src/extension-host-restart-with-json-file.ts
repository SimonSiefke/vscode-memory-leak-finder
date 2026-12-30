import type { TestContext } from '../types.ts'

export const skip = 1

const languageStatus = 'status.languageStatus'

export const setup = async ({ Editor, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: '{ "a": 1 }\n', name: 'data.json' }])
  await Editor.closeAll()
  await SideBar.hide()
  await Workspace.updateWorkspaceSettings({
    // inline suggestions show a language status without an extension
    'chat.disableAIFeatures': true,
  })
  await Editor.open('data.json')
  await StatusBar.shouldHaveItem(languageStatus, true, { timeout: 60_000 })
}

export const run = async ({ Extensions, StatusBar }: TestContext): Promise<void> => {
  // The builtin json extension creates an output channel each time the extension host starts
  await Extensions.restart()
  await StatusBar.shouldHaveItem(languageStatus, true, { timeout: 60_000 })
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
}
