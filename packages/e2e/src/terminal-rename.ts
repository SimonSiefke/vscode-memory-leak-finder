import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Terminal.show()
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.rename('first')
  await Terminal.rename('second')
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
