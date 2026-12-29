import type { TestContext } from '../types.ts'

export const skip = 1

// The agent host always opens this inspector port when running from sources.
const inspectPort = 5878

const openAndExit = async (Terminal: TestContext['Terminal']): Promise<void> => {
  await Terminal.createWithProfile('Agent Host (This Computer)')
  await Terminal.exitShell()
}

export const setup = async ({ Editor, ExternalRuntime, Terminal }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Terminal.killAll()
  await openAndExit(Terminal)
  await ExternalRuntime.attachExternalRuntime({ command: 'agentHostMain', inspectPort })
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  await openAndExit(Terminal)
}
