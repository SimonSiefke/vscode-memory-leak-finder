import * as MeasureSession from '../MeasureSession/MeasureSession.ts'
import type { Dynamic } from '../Types/Types.ts'

export const commandMap: Readonly<Record<string, (...args: readonly Dynamic[]) => Dynamic>> = {
  'Measure.compare': MeasureSession.compare,
  'Measure.create': MeasureSession.create,
  'Measure.releaseResources': MeasureSession.releaseResources,
  'Measure.start': MeasureSession.start,
  'Measure.stop': MeasureSession.stop,
}
