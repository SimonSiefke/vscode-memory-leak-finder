import type { TestContext } from '../types.js'

export const skip = process.platform === 'darwin'

export const setup = async ({ TitleBar }: TestContext): Promise<void> => {
  // @ts-expect-error
  await TitleBar.ensureCommandCenterVisible()
}

export const run = async ({ TitleBar }: TestContext): Promise<void> => {
  // @ts-expect-error
  await TitleBar.hideCommandCenter()
  // @ts-expect-error
  await TitleBar.showCommandCenter()
}
