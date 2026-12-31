import type { TestContext } from '../types.ts'

export const skip = 1

const languageStatus = 'status.languageStatus'

export const setup = async ({ Editor, Electron, Extensions, Profile, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: '{ "a": 1 }\n', name: 'data.json' }])
  await Editor.closeAll()
  // the extension is only installed in the default profile
  await Extensions.add({
    expectedName: 'View Welcome Content',
    path: 'packages/e2e/fixtures/sample.view-welcome-content',
  })
  await SideBar.hide()
  // opens the profiles editor in a tab, so that it can be closed
  await Workspace.updateWorkspaceSettings({
    // inline suggestions show a language status without an extension
    'chat.disableAIFeatures': true,
    'workbench.editor.useModal': 'off',
  })
  await Editor.open('data.json')
  await Electron.mockDialog({
    response: 1,
  })
  await Profile.create({
    name: 'test',
    removeOthers: true,
  })
  await Editor.closeAll()
  await Editor.open('data.json')
  await StatusBar.shouldHaveItem(languageStatus, true, { timeout: 60_000 })
}

export const run = async ({ Profile, StatusBar }: TestContext): Promise<void> => {
  // The language status is provided by an extension: it is removed when the extensions are stopped
  // and shown again when they have been started for the other profile
  await Profile.switchTo({ badge: 'TE', name: 'Default' })
  await StatusBar.shouldHaveItem(languageStatus, true, { timeout: 60_000 })
  await Profile.switchTo({ badge: 'TE', name: 'test' })
  await StatusBar.shouldHaveItem(languageStatus, true, { timeout: 60_000 })
}

export const teardown = async ({ Editor, Profile, Workspace }: TestContext): Promise<void> => {
  await Profile.removeAndWait({
    name: 'test',
  })
  await Editor.closeAll()
  await Workspace.setFiles([])
}
