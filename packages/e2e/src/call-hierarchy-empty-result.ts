import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'nothing is called here\n', name: 'call-hierarchy.txt' }])
  await Editor.closeAll()
  // searching for a file waits for the extension host, so open it before the extension is added
  await Editor.goToFile({
    column: 2,
    file: 'call-hierarchy.txt',
    line: 1,
  })
  await Extensions.add({
    expectedName: 'Call Hierarchy Empty',
    path: 'packages/e2e/fixtures/sample.call-hierarchy-empty',
  })
  await QuickPick.waitForCommand('Peek Call Hierarchy', 60_000)
}

export const run = async ({ CallHierarchy }: TestContext): Promise<void> => {
  await CallHierarchy.openWithoutResults()
  await CallHierarchy.close()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
