import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, IssueReporter }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'status-bar-sample',
    path: 'packages/e2e/fixtures/sample.status-bar-item',
  })
  await IssueReporter.open()
  await IssueReporter.selectTarget('A VS Code extension')
  await IssueReporter.selectExtension('status-bar-sample')
}

export const run = async ({ IssueReporter }: TestContext): Promise<void> => {
  await IssueReporter.selectTarget('Extensions Marketplace')
  await IssueReporter.selectTarget('A VS Code extension')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
