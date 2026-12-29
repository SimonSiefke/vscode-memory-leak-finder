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
  const alphaUrl = 'https://example.com/1', betaUrl = 'https://example.com/2'
  console.log(alphaUrl, betaUrl)
}, 1000)`,
      name: 'index.js',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('index.js')
  await Extensions.add({
    expectedName: 'Debug Hover Links',
    path: 'packages/e2e/fixtures/sample.debug-hover-links',
  })
  await Editor.closeAll()
  await QuickPick.executeCommand('View: Show Run and Debug')
  await Editor.open('index.js')
  await QuickPick.executeCommand('Debug Hover Links: Start')
  await RunAndDebug.waitForPaused({
    file: 'index.js',
    hasCallStack: false,
    line: 12,
  })
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.showDebugHoverWithMouse({
    expectedValue: "'https://example.com/1'",
    variable: 'alphaUrl',
  })
  await Editor.showDebugHoverWithMouse({
    expectedValue: "'https://example.com/2'",
    variable: 'betaUrl',
  })
}

export const teardown = async ({ Editor, RunAndDebug }: TestContext): Promise<void> => {
  await RunAndDebug.stop()
  await Editor.closeAll()
}
