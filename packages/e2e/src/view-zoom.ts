import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'hello world',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.txt')
}

export const run = async ({ View }: TestContext): Promise<void> => {
  const width = await View.getWindowWidth()
  await View.zoom('View: Zoom In')
  const zoomedWidth = await View.getWindowWidth()
  if (zoomedWidth >= width) {
    throw new Error(`Expected zoomed window width ${zoomedWidth} to be smaller than ${width}`)
  }
  await View.zoom('View: Reset Zoom')
  const resetWidth = await View.getWindowWidth()
  if (resetWidth !== width) {
    throw new Error(`Expected window width ${resetWidth} to be ${width}`)
  }
}

export const teardown = async ({ Editor, View }: TestContext): Promise<void> => {
  await View.zoom('View: Reset Zoom')
  await Editor.closeAll()
}
