import type { TestContext } from '../types.js'

export const skip = process.platform === 'darwin'

export const setup = async ({ TitleBar }: TestContext): Promise<void> => {
  // @ts-expect-error
  await TitleBar.ensureLayoutControlsVisible()
}

export const run = async ({ TitleBar }: TestContext): Promise<void> => {
  // @ts-expect-error
  await TitleBar.hideLayoutControls()
  // @ts-expect-error
  await TitleBar.showLayoutControls()
}
