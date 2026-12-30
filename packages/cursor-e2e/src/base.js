/** @param {import('../../e2e/types.ts').TestContext} context */
export const run = async ({ Workbench }) => {
  await Workbench.shouldBeVisible()
}
