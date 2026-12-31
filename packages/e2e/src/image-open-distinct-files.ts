import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 40

let index = 0

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles(
    Array.from({ length: fileCount }, (_, i) => ({
      content: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="${i + 1}" /></svg>`,
      name: `image-${i}.svg`,
    })),
  )
  await Workspace.updateWorkspaceSettings({
    'workbench.editorAssociations': {
      '*.svg': 'imagePreview.previewEditor',
    },
  })
  await Editor.closeAll()
  await SideBar.hide()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  // a new image each time, so that everything that is kept for an image is visible
  await Editor.open(`image-${index++}.svg`)
  await Editor.closeAll()
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.updateWorkspaceSettings({ 'workbench.editorAssociations': undefined })
}
