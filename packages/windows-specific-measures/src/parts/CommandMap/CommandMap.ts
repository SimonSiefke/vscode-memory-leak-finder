import * as Poolmon from '../Poolmon/Poolmon.ts'
import type { Dynamic } from '../Types/Types.ts'
import * as WindowsHandles from '../WindowsHandles/WindowsHandles.ts'

export const commandMap: Readonly<Record<string, (...args: readonly Dynamic[]) => Dynamic>> = {
  'Poolmon.capture': Poolmon.capture,
  'Poolmon.captureWithIdleSnapshots': Poolmon.captureWithIdleSnapshots,
  'Poolmon.compare': Poolmon.compareSnapshots,
  'Poolmon.createState': Poolmon.createState,
  'WindowsHandles.capture': WindowsHandles.capture,
  'WindowsHandles.compare': WindowsHandles.compareSnapshots,
}
