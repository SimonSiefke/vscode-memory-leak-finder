import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Terminal.show()
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.split()
  await Terminal.unsplit()
  await Terminal.killSecond()
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
