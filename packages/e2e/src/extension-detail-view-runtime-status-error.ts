import type { TestContext } from '../types.ts'

export const skip = 1

const name = 'Extension Runtime Error'

let count = 0

export const setup = async ({ Editor, ExtensionDetailView, Extensions, QuickPick }: TestContext): Promise<void> => {
  count = 0
  await Editor.closeAll()
  await Extensions.add({
    expectedName: name,
    path: 'packages/e2e/fixtures/sample.extension-runtime-error',
  })
  await QuickPick.waitForCommand('Extension Runtime Error: Throw', 60_000)
  await Extensions.show()
  await Extensions.search(`@installed ${name}`)
  await Extensions.first.shouldBe(name)
  await Extensions.first.click()
  await ExtensionDetailView.openTab('Features', { webView: false })
  await ExtensionDetailView.openFeature('Runtime Status')
  await ExtensionDetailView.shouldHaveRuntimeStatus('Activation')
}

export const run = async ({ ExtensionDetailView, QuickPick }: TestContext): Promise<void> => {
  count++
  await QuickPick.executeCommand('Extension Runtime Error: Throw')
  await ExtensionDetailView.shouldHaveRuntimeStatus(`Uncaught Errors (${count})`)
}
