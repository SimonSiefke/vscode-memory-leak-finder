/** @param {import('../../e2e/types.ts').TestContext} context */
export const run = async ({ Workbench, QuickPick }) => {
  await QuickPick.executeCommand('New Chat')
}
