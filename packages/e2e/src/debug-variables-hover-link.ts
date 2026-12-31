import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Explorer, Extensions, QuickPick, RunAndDebug, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: `// 1
// 2
// 3
// 4
// 5
// 6
// 7
// 8
// 9
setInterval(() => {
  const docsUrl = 'https://example.com/docs'
  console.log(docsUrl)
}, 1000)`,
      name: 'index.js',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('index.js')
  await Extensions.add({
    expectedName: 'Debug Variable Links',
    path: 'packages/e2e/fixtures/sample.debug-variable-links',
  })
  await Editor.closeAll()
  await QuickPick.executeCommand('View: Show Run and Debug')
  await Editor.open('index.js')
  await QuickPick.executeCommand('Debug Variable Links: Start')
  await RunAndDebug.waitForPaused({
    file: 'index.js',
    hasCallStack: false,
    line: 12,
  })
}

export const run = async ({ RunAndDebug }: TestContext): Promise<void> => {
  await RunAndDebug.showVariableLinkHoverWithMouse({ variableName: 'docsUrl', variableValue: "'https://example.com/docs'" })
  await RunAndDebug.hideVariableHoverWithMouse()
}

export const teardown = async ({ Editor, RunAndDebug }: TestContext): Promise<void> => {
  await RunAndDebug.stop()
  await Editor.closeAll()
}
