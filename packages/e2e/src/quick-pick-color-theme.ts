import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.showColorTheme()
}

export const run = async ({ Colors, QuickPick, Workbench }: TestContext): Promise<void> => {
  // The default theme is Dark 2026; the next dark themes in the picker are Abyss and Dark (Visual Studio).
  await Workbench.shouldHaveEditorBackground(Colors.Dark2026)
  await QuickPick.focusNext()
  await Workbench.shouldHaveEditorBackground(Colors.Abyss)
  await QuickPick.focusNext()
  await Workbench.shouldHaveEditorBackground(Colors.VisualStudioDark)
  await QuickPick.focusPrevious()
  await QuickPick.focusPrevious()
  await Workbench.shouldHaveEditorBackground(Colors.Dark2026)
}
