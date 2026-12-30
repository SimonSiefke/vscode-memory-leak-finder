import { sampleInstances } from '../SampleInstances/SampleInstances.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.NativeImageRetainedBytes
export const targets = [TargetId.Node]
export const create = (session: Session) => [session] as const

// Serialized into the Electron main process. Avoid toBitmap(), which copies the pixels.
export function sample(this: any[]) {
  let images = 0
  let representations = 0
  let bytes = 0
  for (const image of this) {
    // Inspector results may include objects inheriting the prototype without a native wrapper.
    try {
      if (image.isEmpty()) continue
    } catch (error) {
      if (error instanceof TypeError) continue
      throw error
    }
    images++
    for (const scale of new Set<number>(image.getScaleFactors())) {
      const { width, height } = image.getSize(scale)
      // Electron returns logical dimensions even when a scale is specified.
      bytes += Math.round(width * scale) * Math.round(height * scale) * 4
      representations++
    }
  }
  return { images, representations, bytes }
}

const prototype = `(() => {
  const api = globalThis._____electron?.nativeImage ?? globalThis.electronE2E?.nativeImage
  if (!api) throw new Error('native-image-retained-bytes requires the Electron main process')
  return Object.getPrototypeOf(api.createEmpty())
})()`
export const start = (session: Session) => sampleInstances(session, prototype, sample)

export const stop = start
type Sample = Awaited<ReturnType<typeof start>>
export const compare = (before: Sample, after: Sample) => ({ before, after, delta: after.bytes - before.bytes })
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = ({ before, after, delta }: Report) =>
  `Estimated NativeImage bytes: ${before.bytes} → ${after.bytes} (delta ${delta}), ${after.images} images, ${after.representations} representations`
