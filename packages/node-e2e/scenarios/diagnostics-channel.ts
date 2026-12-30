import diagnostics from 'node:diagnostics_channel'
import { AsyncLocalStorage } from 'node:async_hooks'

export const runtimes = ['node', 'bun']

const storage = new AsyncLocalStorage()

export const run = async () => {
  const channel = diagnostics.channel('node-e2e')
  const listener = () => {}
  channel.subscribe(listener)
  channel.bindStore(storage, (value) => value)
  channel.runStores({}, () => {})
  channel.unbindStore(storage)
  channel.unsubscribe(listener)
  const tracing = diagnostics.tracingChannel('node-e2e-tracing')
  const handlers = { start() {}, end() {}, asyncStart() {}, asyncEnd() {}, error() {} }
  tracing.subscribe(handlers)
  await tracing.tracePromise(async () => {}, {})
  tracing.unsubscribe(handlers)
}
