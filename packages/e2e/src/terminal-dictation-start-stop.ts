import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Panel, QuickPick, Terminal }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Panel.hide()
  await Terminal.killAll()
  await Terminal.show({
    waitForReady: true,
  })
  // the extension also turns off the built-in dictation, which needs a microphone
  await Extensions.add({
    expectedName: 'Speech Provider Sample',
    path: 'packages/e2e/fixtures/sample.speech-provider',
  })
  await QuickPick.waitForCommand('Voice: Start Dictation in Terminal', 60_000)
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.startDictation()
  await Terminal.stopDictation()
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
