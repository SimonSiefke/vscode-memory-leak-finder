import { createTracing } from 'node:trace_events'

export const run = () => {
  const tracing = createTracing({ categories: ['node.perf'] })
  tracing.enable()
  tracing.disable()
}
