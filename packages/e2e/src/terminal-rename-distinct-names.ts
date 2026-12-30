import type { TestContext } from '../types.ts'

export const skip = 1

let index = 0

export const setup = async ({ Terminal }: TestContext): Promise<void> => {
  index = 0
  await Terminal.killAll()
  await Terminal.show()
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  // a new name each time, so that everything that is kept for a name is visible
  await Terminal.rename(`name-${10 + index++}`)
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
