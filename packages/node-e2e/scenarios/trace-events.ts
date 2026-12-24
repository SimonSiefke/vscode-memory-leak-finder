import { createTracing } from 'node:trace_events'

export const runtimes = ['node', 'bun']

export const run = () => {
  const tracing = createTracing({ categories: ['node.perf'] })
  tracing.enable()
  tracing.disable()
}
