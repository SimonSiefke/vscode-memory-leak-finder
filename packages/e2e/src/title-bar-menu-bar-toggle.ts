import type { TestContext } from '../types.js'

export const skip = process.platform === 'darwin'

export const run = async ({ TitleBar }: TestContext): Promise<void> => {
  // @ts-expect-error
  await TitleBar.hideMenuBar()
  // @ts-expect-error
  await TitleBar.showMenuBar()
}
