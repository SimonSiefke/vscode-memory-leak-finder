import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export const cycles = 22
/** Cycles before the first snapshot. */
export const warmup = 5

const lead = 0.6
const hold = 3
// The first cycles are slow enough to follow. The others only show the growth.
const durations = Array.from({ length: cycles }, (_, i) => Math.max(0.7, 1.7 - i * 0.2))
/** starts[i] is the second in which cycle i + 1 starts. The last entry is the end of the last cycle. */
export const starts = durations.reduce((all, duration) => [...all, all.at(-1)! + duration], [lead])
export const duration = starts.at(-1)! + hold

/** Returns 4.5 in the middle of the fifth cycle. */
export const cycleAt = (time: number): number => {
  const i = starts.findIndex((start) => start > time)
  if (i === -1) {
    return cycles
  }
  return i === 0 ? 0 : i - 1 + (time - starts[i - 1]) / durations[i - 1]
}

export interface Player {
  readonly playing: Ref<boolean>
  readonly seek: (time: number) => void
  readonly time: Ref<number>
  readonly toggle: () => void
}

/** Plays while the element is visible. With reduced motion, it shows the last frame until the reader presses play. */
export const usePlayer = (element: Ref<HTMLElement | undefined>): Player => {
  const time = ref(duration)
  const playing = ref(false)
  let visible = false
  let frame = 0
  let last = 0
  let observer: IntersectionObserver | undefined

  const tick = (now: number) => {
    frame = 0
    if (playing.value && visible) {
      time.value = (time.value + Math.min(0.1, (now - last) / 1000)) % duration
      last = now
      frame = requestAnimationFrame(tick)
    }
  }
  const request = () => {
    if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  onMounted(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      time.value = 0
      playing.value = true
    }
    observer = new IntersectionObserver((entries) => {
      visible = entries.at(-1)!.isIntersecting
      request()
    })
    observer.observe(element.value!)
  })
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    observer?.disconnect()
  })
  return {
    playing,
    seek(value) {
      playing.value = false
      time.value = value
    },
    time,
    toggle() {
      if (!playing.value && time.value > starts.at(-1)! - 0.01) {
        time.value = 0
      }
      playing.value = !playing.value
      request()
    },
  }
}
