import { createHistogram, monitorEventLoopDelay, performance, PerformanceObserver } from 'node:perf_hooks'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const observed = new Promise<void>((resolve) => {
    const observer = new PerformanceObserver(() => {
      observer.disconnect()
      resolve()
    })
    observer.observe({ entryTypes: ['mark', 'measure', 'function', 'gc', 'http', 'net', 'dns'] })
  })
  performance.mark('a')
  performance.measure('b', 'a')
  performance.timerify(() => {})()
  await observed
  performance.clearMarks()
  performance.clearMeasures()
  createHistogram().record(1)
  const delay = monitorEventLoopDelay()
  delay.enable()
  delay.disable()
}
