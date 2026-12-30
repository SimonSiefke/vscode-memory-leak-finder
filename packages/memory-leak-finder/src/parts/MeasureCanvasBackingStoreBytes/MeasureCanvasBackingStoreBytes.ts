import { sampleInstances } from '../SampleInstances/SampleInstances.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.CanvasBackingStoreBytes
export const targets = [TargetId.Browser]
export const create = (session: Session) => [session] as const

export function sample(this: { width: number; height: number }[]) {
  let bytes = 0
  for (const { width, height } of this) bytes += width * height * 4
  return { count: this.length, bytes }
}

export const start = async (session: Session) => {
  const html = await sampleInstances(session, 'HTMLCanvasElement.prototype', sample)
  const offscreen = await sampleInstances(session, 'OffscreenCanvas.prototype', sample)
  return { html, offscreen, bytes: html.bytes + offscreen.bytes }
}

export const stop = start
type Sample = Awaited<ReturnType<typeof start>>
export const compare = (before: Sample, after: Sample) => ({ before, after, delta: after.bytes - before.bytes })
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = ({ before, after, delta }: Report) =>
  `Estimated canvas backing bytes: ${before.bytes} → ${after.bytes} (delta ${delta}), ${after.html.count} HTML, ${after.offscreen.count} offscreen`
