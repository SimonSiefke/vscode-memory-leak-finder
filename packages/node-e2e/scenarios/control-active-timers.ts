import type { Scenario } from '../src/types.ts'

// The first two leave one timer behind in every cycle. The others clean up.
export const scenarios: Record<string, Scenario> = {
  interval: {
    run() {
      setInterval(() => {}, 60_000).unref()
    },
  },
  timeout: {
    run() {
      setTimeout(() => {}, 60_000).unref()
    },
  },
  cleared: {
    run() {
      clearInterval(setInterval(() => {}, 60_000))
      clearTimeout(setTimeout(() => {}, 60_000))
    },
  },
  fired: {
    run: () => new Promise<void>((resolve) => setTimeout(resolve, 1)),
  },
}
